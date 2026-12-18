import hashlib
import ipaddress
import os
import json
import logging
import socket
from dataclasses import dataclass, field
from typing import Any, Optional
import requests
from src.entities.user_credential import Neo4jCredentials
from transformers import AutoTokenizer, AutoModel
from langchain_huggingface import HuggingFaceEmbeddings
from threading import Lock, RLock
from urllib.parse import urlparse
from src.shared.llm_graph_builder_exception import LLMGraphBuilderException
from langchain_google_genai import GoogleGenerativeAIEmbeddings
from langchain_openai import OpenAIEmbeddings
from langchain_neo4j import Neo4jGraph
from neo4j import GraphDatabase
from neo4j.exceptions import TransientError
from langchain_community.graphs.graph_document import GraphDocument
from typing import List
import re
import time
from pathlib import Path
import boto3
from langchain_community.embeddings import BedrockEmbeddings
from langchain_core.callbacks import BaseCallbackHandler


# --- Embedding Configuration ---

@dataclass
class EmbeddingConfig:
    """Embedding configuration passed from frontend"""
    provider: str        # 'sentence-transformer' | 'qwen' | 'tencent' | 'openai'
    model: str
    api_key: Optional[str] = field(default=None, repr=False)  # repr=False to prevent accidental logging
    base_url: Optional[str] = None


def parse_embedding_config(embedding_config_json: str) -> Optional[EmbeddingConfig]:
    """Parse Embedding configuration from a JSON string.

    Args:
        embedding_config_json: JSON string with keys: provider, model, api_key, base_url

    Returns:
        EmbeddingConfig instance, or None if input is empty/invalid.
    """
    if not embedding_config_json:
        return None

    try:
        config = json.loads(embedding_config_json)
        return EmbeddingConfig(
            provider=config.get("provider"),
            model=config.get("model"),
            api_key=config.get("api_key"),
            base_url=config.get("base_url"),
        )
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        logging.warning(f"Failed to parse embedding_config: {e}")
        return None


# --- Embedding Model Helpers ---
_embedding_instances = {}
_embedding_locks = {}


def _canonical_sentence_transformer_model_name(model_name: str) -> str:
    """Map short aliases to canonical Hugging Face sentence-transformer IDs."""
    aliases = {
        "all-MiniLM-L6-v2": "sentence-transformers/all-MiniLM-L6-v2",
        "all-MiniLM-L12-v2": "sentence-transformers/all-MiniLM-L12-v2",
        "paraphrase-multilingual-mpnet-v2": "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
        "bge-large-zh": "BAAI/bge-large-zh-v1.5",
        "bge-base-zh": "BAAI/bge-base-zh-v1.5",
        "bge-m3": "BAAI/bge-m3",
        "bge-small-zh": "BAAI/bge-small-zh-v1.5",
        "Qwen3-Embedding-0.6B": "Qwen/Qwen3-Embedding-0.6B",
    }
    return aliases.get(model_name, model_name)


def _is_model_in_cache(model_name: str) -> bool:
    """Check if model exists in HuggingFace cache."""
    from pathlib import Path
    hf_cache = Path.home() / ".cache" / "huggingface" / "hub"
    # Convert model name to cache directory name (e.g., "Qwen/Qwen3-Embedding-0.6B" -> "models--Qwen--Qwen3-Embedding-0.6B")
    cache_name = "models--" + model_name.replace("/", "--")
    cache_dir = hf_cache / cache_name
    return cache_dir.exists() and any(cache_dir.iterdir())


def _get_sentence_transformer_embedding(model_name: str, model_path: str = None, progress_callback=None):
    """Threadsafe singleton for HuggingFaceEmbeddings.
    Uses HuggingFace cache (~/.cache/huggingface/hub/) directly, no separate download.
    """
    download_name = _canonical_sentence_transformer_model_name(model_name)
    if model_name not in _embedding_locks:
        _embedding_locks[model_name] = Lock()
    if model_name in _embedding_instances:
        return _embedding_instances[model_name]
    with _embedding_locks[model_name]:
        if model_name in _embedding_instances:
            return _embedding_instances[model_name]
        if progress_callback:
            progress_callback(f"正在加载模型: {download_name}")

        # Check if model is in cache first
        is_cached = _is_model_in_cache(download_name)
        if is_cached:
            # Model in cache - load offline to avoid network requests
            logging.info(f"Model {model_name} found in cache, loading offline")
            # Set env vars BEFORE importing/initializing to ensure they take effect
            os.environ['HF_HUB_OFFLINE'] = '1'
            os.environ['TRANSFORMERS_OFFLINE'] = '1'
            os.environ['HF_DATASETS_OFFLINE'] = '1'
        else:
            # Model not in cache - use mirror for download
            logging.info(f"Model {model_name} not in cache, will download from mirror")
            os.environ.setdefault('HF_ENDPOINT', 'https://hf-mirror.com')
            # Ensure offline mode is NOT set when we need to download
            os.environ.pop('HF_HUB_OFFLINE', None)
            os.environ.pop('TRANSFORMERS_OFFLINE', None)

        # Initialize with cache folder explicitly set
        _embedding_instances[model_name] = HuggingFaceEmbeddings(
            model_name=download_name,
        )
        if progress_callback:
            progress_callback(f"模型加载完成: {model_name}")
        logging.info(f"Embedding model {model_name} initialized (HF cache: {download_name}).")
        return _embedding_instances[model_name]

def _get_bedrock_embeddings(model_name: str):
    """
    Creates and returns a BedrockEmbeddings object using the specified model name.
    Args:
        model_name (str): The name of the model to use for embeddings.
    Returns:
        BedrockEmbeddings: An instance of the BedrockEmbeddings class.
    """
    try:
        env_value = get_value_from_env("BEDROCK_EMBEDDING_MODEL_KEY")
        if not env_value:
            raise ValueError("Environment variable 'BEDROCK_EMBEDDING_MODEL' is not set.")
        try:
            aws_access_key, aws_secret_key, region_name = env_value.split(",")
        except ValueError:
            raise ValueError(
                "Environment variable 'BEDROCK_EMBEDDING_MODEL_KEY' is improperly formatted. "
                "Expected format: 'aws_access_key,aws_secret_key,region_name'."
            )
        bedrock_client = boto3.client(
                service_name="bedrock-runtime",
                region_name=region_name.strip(),
                aws_access_key_id=aws_access_key.strip(),
                aws_secret_access_key=aws_secret_key.strip(),
            )
        bedrock_embeddings = BedrockEmbeddings(
            model_id=model_name.strip(),
            client=bedrock_client
        )
        return bedrock_embeddings
    except Exception as e:
        logging.error(f"An unexpected error occurred: {e}")
        raise

def _get_qwen_embeddings(
    model_name: str,
    api_key: Optional[str] = None,
    base_url: Optional[str] = None,
):
    """
    Creates and returns a Qwen text embedding using DashScope OpenAI-compatible API.
    Args:
        model_name (str): The embedding model name (e.g., "text-embedding-v3").
        api_key (str, optional): API key. Defaults to None (uses env var).
        base_url (str, optional): API endpoint. Defaults to None (uses env var or DashScope default).
    Returns:
        OpenAIEmbeddings: An instance configured for DashScope's OpenAI-compatible endpoint.
    """
    try:
        # Use provided api_key/base_url, or fall back to env var
        if not api_key or not base_url:
            env_value = get_value_from_env("QWEN_EMBEDDING_MODEL_KEY")
            if not env_value:
                raise ValueError("Environment variable 'QWEN_EMBEDDING_MODEL_KEY' is not set.")
            env_endpoint, env_key = env_value.split(",")
            api_key = api_key or env_key.strip()
            base_url = base_url or env_endpoint.strip()

        embeddings = OpenAIEmbeddings(
            model=model_name,
            api_key=api_key,
            base_url=base_url,
        )
        return embeddings
    except Exception as e:
        logging.error(f"Error creating Qwen embeddings: {e}")
        raise

def _get_tencent_embeddings(model_name: str):
    """
    Creates and returns a Tencent semantic embedding.
    Args:
        model_name (str): The embedding model name (e.g., "huanxing-emb-2024-07-31").
    Returns:
        OpenAIEmbeddings: An instance configured for Tencent's OpenAI-compatible endpoint.
    """
    try:
        env_value = get_value_from_env("TENCENT_EMBEDDING_MODEL_KEY")
        if not env_value:
            raise ValueError("Environment variable 'TENCENT_EMBEDDING_MODEL_KEY' is not set.")
        api_endpoint, api_key = env_value.split(",")
        embeddings = OpenAIEmbeddings(
            model=model_name,
            api_key=api_key.strip(),
            base_url=api_endpoint.strip(),
        )
        return embeddings
    except Exception as e:
        logging.error(f"Error creating Tencent embeddings: {e}")
        raise

# --- SSRF Guard Helpers ---
_SSRF_MAX_REDIRECTS = 5


def is_public_ip(ip_str: str) -> bool:
    """Returns False for private, loopback, link-local, multicast, reserved or unspecified IPs."""
    ip = ipaddress.ip_address(ip_str)
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )

def assert_public_http_url(url: str):
    """
    Guards against SSRF: ensures the URL is http(s) and every IP it resolves to
    is a public address (blocks internal services, cloud metadata endpoints, etc).
    Raises ValueError if the URL is unsafe.
    """
    p = urlparse(url)
    if p.scheme not in ("http", "https"):
        raise ValueError("Only http(s) URLs are allowed")
    if not p.hostname:
        raise ValueError("URL is missing a hostname")
    try:
        addrinfo = socket.getaddrinfo(p.hostname, None)
    except socket.gaierror as exc:
        raise ValueError(f"Unable to resolve host: {p.hostname}") from exc
    resolved_ips = {sockaddr[0] for _, _, _, _, sockaddr in addrinfo}
    if not resolved_ips or not all(is_public_ip(ip) for ip in resolved_ips):
        raise ValueError(f"Access to internal addresses is blocked: {p.hostname}")


def fetch_public_url(url: str, session: requests.Session = None, max_redirects: int = _SSRF_MAX_REDIRECTS, **kwargs):
    """
    Safely GETs a URL while guarding against SSRF, including via redirects:
    validates the URL (and every redirect hop) resolves only to public IP
    addresses before following it.

    Returns:
        tuple: (requests.Response, final_url)
    """
    session = session or requests
    current_url = url
    for _ in range(max_redirects + 1):
        assert_public_http_url(current_url)
        response = session.get(current_url, allow_redirects=False, **kwargs)
        if response.is_redirect or response.is_permanent_redirect:
            next_url = response.headers.get('Location')
            if not next_url:
                return response, current_url
            current_url = requests.compat.urljoin(current_url, next_url)
            continue
        return response, current_url
    raise ValueError("Too many redirects")


def get_chunk_and_graphDocument(graph_document_list, chunkId_chunkDoc_list):
  logging.info("creating list of chunks and graph documents in get_chunk_and_graphDocument func")
  lst_chunk_chunkId_document=[]
  for graph_document in graph_document_list:            
          for chunk_id in graph_document.source.metadata['combined_chunk_ids'] :
            lst_chunk_chunkId_document.append({'graph_doc':graph_document,'chunk_id':chunk_id})
                  
  return lst_chunk_chunkId_document

# Global Neo4j driver pool cache: key -> (driver, ref_count)
# Key is a hashable tuple (uri, database) to share connection pool across users with same DB
_neo4j_driver_cache: dict = {}  # type: ignore[assignment]
_neo4j_driver_lock = RLock()


class _PooledNeo4jGraph(Neo4jGraph):
    """Subclass of Neo4jGraph with a no-op __del__ so the pooled driver
    is not accidentally closed when a short-lived wrapper is garbage-collected."""
    def __del__(self) -> None:
        pass


def normalize_neo4j_uri(uri: str) -> str:
    """Convert neo4j:// URIs to bolt:// to avoid Driver 6.x routing issues with Neo4j 5.x servers."""
    if not uri.startswith(("bolt://", "bolt+s://")):
        uri = uri.replace("neo4j://", "bolt://", 1)
    return uri


def _driver_cache_key(credentials) -> tuple:
    """Generate a unique key for driver caching based on database identity."""
    return (credentials.uri, credentials.database or "neo4j")


def create_graph_database_connection(credentials):
    normalized_uri = normalize_neo4j_uri(credentials.uri)
    key = _driver_cache_key(credentials)
    logging.info(f"create_graph_database_connection: uri={normalized_uri}, userName={credentials.userName}, password={'SET' if credentials.password else 'NONE'}, database={credentials.database}")
    with _neo4j_driver_lock:
        if key in _neo4j_driver_cache:
            driver, _ = _neo4j_driver_cache[key]
            try:
                driver.verify_connectivity()
            except Exception as e:
                logging.warning(f"Cached driver for {key} is no longer valid, recreating. Error: {e}")
                try:
                    driver.close()
                except Exception:
                    pass
                del _neo4j_driver_cache[key]
                driver = GraphDatabase.driver(
                    normalized_uri,
                    auth=(credentials.userName, credentials.password),
                    max_connection_pool_size=50,
                    connection_acquisition_timeout=300,
                    keep_alive=True,
                )
                # Verify new driver is working before caching
                driver.verify_connectivity()
                _neo4j_driver_cache[key] = (driver, 1)
        else:
            driver = GraphDatabase.driver(
                normalized_uri,
                auth=(credentials.userName, credentials.password),
                max_connection_pool_size=50,
                connection_acquisition_timeout=300,
                keep_alive=True,
            )
            _neo4j_driver_cache[key] = (driver, 1)

    # Create a pooled wrapper and inject the cached driver.
    graph = object.__new__(_PooledNeo4jGraph)
    graph._driver = driver
    graph._database = credentials.database or "neo4j"
    graph.timeout = None
    graph.sanitize = True
    graph._enhanced_schema = False
    graph.schema = ""
    graph.structured_schema = {}
    return graph



MODEL_DIMENSIONS = {
    "openai": {
        "text-embedding-3-large": 3072,
        "text-embedding-3-small": 1536,
        "text-embedding-ada-002": 1536,
    },
    "gemini": {
        "gemini-embedding-001": 3072,
        "text-embedding-005": 768,
    },
    "titan": {
        "amazon.titan-embed-text-v2:0": 1024,
        "amazon.titan-embed-text-v1": 1536,
    },
    "sentence-transformer": {
        "all-MiniLM-L6-v2": 384,
        "sentence-transformers/all-MiniLM-L6-v2": 384,
        "all-MiniLM-L12-v2": 384,
        "sentence-transformers/all-MiniLM-L12-v2": 384,
        "paraphrase-multilingual-mpnet-v2": 384,
        "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2": 384,
        "bge-large-zh": 1024,
        "BAAI/bge-large-zh-v1.5": 1024,
        "bge-base-zh": 768,
        "BAAI/bge-base-zh-v1.5": 768,
        "bge-m3": 1024,
        "BAAI/bge-m3": 1024,
        "bge-small-zh": 512,
        "BAAI/bge-small-zh-v1.5": 512,
        "Qwen/Qwen3-Embedding-0.6B": 1024,
    },
    "qwen": {
        "text-embedding-v3": 1024,
        "text-embedding-v4": 3072,
        "Qwen3-Embedding-0.6B": 1024,
    },
    "tencent": {
        "huanxing-emb-2024-07-31": 2048,
    },
}


def get_embedding_dimension(embedding_provider: str, embedding_model_name: str) -> int:
    """Get embedding dimension without loading the model."""
    provider = embedding_provider.lower()
    model = embedding_model_name
    if provider not in MODEL_DIMENSIONS or model not in MODEL_DIMENSIONS[provider]:
        raise ValueError(f"Unsupported provider/model: {provider}/{model}")
    return MODEL_DIMENSIONS[provider][model]


def load_embedding_model(
    embedding_provider: str,
    embedding_model_name: str,
    api_key: Optional[str] = None,
    base_url: Optional[str] = None,
    progress_callback=None,
):
    """
    Load the appropriate embedding model and return its instance and dimension.

    Args:
        embedding_provider (str): The provider name (e.g., "openai", "gemini", "titan", "sentence-transformer").
        embedding_model_name (str): The specific model name.
        api_key (str, optional): API key for cloud providers. Defaults to None (uses env vars).
        base_url (str, optional): Custom API endpoint. Defaults to None.
        progress_callback (callable, optional): Callback for progress updates.

    Returns:
        tuple: (embedding_instance, dimension)

    Raises:
        ValueError: If provider or model is not supported.
    """
    dimension = get_embedding_dimension(embedding_provider, embedding_model_name)

    provider = embedding_provider.lower()
    model = embedding_model_name

    if provider == "openai":
        embeddings = OpenAIEmbeddings(
            model=model,
            api_key=api_key,
            base_url=base_url,
        )
    elif provider == "gemini":
        embeddings = GoogleGenerativeAIEmbeddings(model=model, vertexai=True)
    elif provider == "titan":
        embeddings = _get_bedrock_embeddings(model)
    elif provider == "sentence-transformer":
        embeddings = _get_sentence_transformer_embedding(model, progress_callback=progress_callback)
    elif provider == "qwen":
        embeddings = _get_qwen_embeddings(model, api_key=api_key, base_url=base_url)
    elif provider == "tencent":
        embeddings = _get_tencent_embeddings(model)
    else:
        raise ValueError(f"Unknown embedding provider: {provider}")

    logging.info(f"Embedding: Using {provider} - {model}, Dimension: {dimension}")
    return embeddings, dimension

def save_graphDocuments_in_neo4j(graph: Neo4jGraph, graph_document_list: List[GraphDocument], max_retries=3, delay=1):
   retries = 0
   while retries < max_retries:
       try:
           graph.add_graph_documents(graph_document_list, baseEntityLabel=True)
           return
       except TransientError as e:
           if "DeadlockDetected" in str(e):
               retries += 1
               logging.info(f"Deadlock detected. Retrying {retries}/{max_retries} in {delay} seconds...")
               time.sleep(delay)  # Wait before retrying
           else:
               raise
   logging.error("Failed to execute query after maximum retries due to persistent deadlocks.")
   raise RuntimeError("Query execution failed after multiple retries due to deadlock.")
           
def handle_backticks_nodes_relationship_id_type(graph_document_list:List[GraphDocument]):
  for graph_document in graph_document_list:
    # Clean node id and types
    cleaned_nodes = []
    for node in graph_document.nodes:
      node_type = str(node.type).strip() if node.type is not None else ""
      node_id = str(node.id).strip() if node.id is not None else ""
      if node_type and node_id:
        node.type = node_type.replace('`', '')
        node.id = node_id
        cleaned_nodes.append(node)
    # Clean relationship id types and source/target node id and types
    cleaned_relationships = []
    for rel in graph_document.relationships:
      # Defensive checks for source/target presence
      src = getattr(rel, "source", None)
      tgt = getattr(rel, "target", None)
      rel_type = str(rel.type).strip() if rel.type is not None else ""
      src_type = str(getattr(src, "type", "")).strip() if src is not None else ""
      src_id = str(getattr(src, "id", "")).strip() if src is not None else ""
      tgt_type = str(getattr(tgt, "type", "")).strip() if tgt is not None else ""
      tgt_id = str(getattr(tgt, "id", "")).strip() if tgt is not None else ""
      if rel_type and src_id and src_type and tgt_id and tgt_type:
        rel.type = rel_type.replace('`', '')
        if src is not None:
          src.type = src_type.replace('`', '')
          src.id = src_id.replace('`', '')
        if tgt is not None:
          tgt.type = tgt_type.replace('`', '')
          tgt.id = tgt_id
        cleaned_relationships.append(rel)
    graph_document.relationships = cleaned_relationships
    graph_document.nodes = cleaned_nodes
  return graph_document_list

def execute_graph_query(graph: Neo4jGraph, query, params=None, max_retries=3, delay=2):
   retries = 0
   while retries < max_retries:
       try:
           return graph.query(query, params) 
       except TransientError as e:
           if "DeadlockDetected" in str(e):
               retries += 1
               logging.info(f"Deadlock detected. Retrying {retries}/{max_retries} in {delay} seconds...")
               time.sleep(delay)  # Wait before retrying
           else:
               raise 
   logging.error("Failed to execute query after maximum retries due to persistent deadlocks.")
   raise RuntimeError("Query execution failed after multiple retries due to deadlock.")

def delete_uploaded_local_file(merged_file_path, file_name):
  file_path = Path(merged_file_path)
  if file_path.exists():
    file_path.unlink()
    logging.info(f'file {file_name} deleted successfully')
   
def close_db_connection(graph, api_name):
  if not graph._driver._closed:
      logging.info(f"closing connection for {api_name} api")
      # graph._driver.close()   
  
def create_gcs_bucket_folder_name_hashed(uri, file_name):
  folder_name = uri + file_name
  folder_name_sha1 = hashlib.sha1(folder_name.encode())
  folder_name_sha1_hashed = folder_name_sha1.hexdigest()
  return folder_name_sha1_hashed

def formatted_time(current_time):
  formatted_time = current_time.strftime('%Y-%m-%d %H:%M:%S %Z')
  return str(formatted_time)

def last_url_segment(url):
  parsed_url = urlparse(url)
  path = parsed_url.path.strip("/")  # Remove leading and trailing slashes
  last_url_segment = path.split("/")[-1] if path else parsed_url.netloc.split(".")[0]
  return last_url_segment


   
def get_value_from_env(key_name: str, default_value: Any = None, data_type: type = str):
  
  value = os.getenv(key_name, None)
  if value is not None and value != '':
    return convert_type(value, data_type)
  elif default_value is not None:
    return convert_type(default_value, data_type)
  else:
    error_msg = f"Environment variable '{key_name}' not found and no default value provided."
    logging.error(error_msg)
    return None


def convert_type(value: str, data_type: type):
    """Convert value to the specified data type."""
    try:
        if data_type in (int, "int"):
            return int(value)
        elif data_type in (float, "float"):
            return float(value)
        elif data_type in (bool, "bool"):
            if isinstance(value, bool):
                return value
            if isinstance(value, (int, float)):
                return bool(value)
            if isinstance(value, str):
                return value.strip().lower() in ["true", "1", "yes"]
            raise ValueError(f"Cannot convert {value!r} to bool")
        elif data_type in (list, dict, "list", "dict"):
            return json.loads(value)
        elif data_type in (str, "str"):
            return str(value)
        else:
            raise TypeError(f"Unsupported data type for conversion: {data_type}")
    except Exception as e:
        logging.error(f"Type conversion error: {e}")
        raise


class UniversalTokenUsageHandler(BaseCallbackHandler):
    def __init__(self):
        self.total_prompt_tokens = 0
        self.total_completion_tokens = 0

    def on_llm_end(self, response, **kwargs):
        usage = response.llm_output.get("token_usage") if response.llm_output else None
       
        if usage:
            self.total_prompt_tokens += usage.get("prompt_tokens") or usage.get("input_tokens") or 0
            self.total_completion_tokens += usage.get("completion_tokens") or usage.get("output_tokens") or 0
            return

        for generations in response.generations:
            for generation in generations:
                if hasattr(generation, 'message'):
                    metadata = getattr(generation.message, 'usage_metadata', {})
                    if metadata:
                        self.total_prompt_tokens += metadata.get("input_tokens", 0)
                        self.total_completion_tokens += metadata.get("output_tokens", 0)

    def report(self):
        return {
            "prompt_tokens": self.total_prompt_tokens,
            "completion_tokens": self.total_completion_tokens,
            "total_tokens": self.total_prompt_tokens + self.total_completion_tokens,
        }

def track_token_usage(
    email: str,
    uri: str,
    usage: int,
    last_used_model: str | None = None,
    operation_type: str | None = None,
) -> int:
    """
    Track and persist token usage for a user.
    - Matches by `email` or `db_url`.
    - Increments daily, monthly and total usage.
    """
    try:
        normalized_email = (email or "").strip().lower() or None
        normalized_db_url = (uri or "").strip() or None
        logging.info(f"Tracking token usage for email: {normalized_email}, uri: {normalized_db_url}, usage: {usage}, operation_type: {operation_type}")
        is_neo4j_user = bool(normalized_email and normalized_email.endswith("@neo4j.com"))
        
        if operation_type == "precheck":
            limits = get_remaining_token_limits(email, uri)
            users_daily_limit = limits.get("daily_limit", 0)
            users_monthly_limit = limits.get("monthly_limit", 0)
            users_daily_used = limits.get("daily_used", 0)
            users_monthly_used = limits.get("monthly_used", 0)
            
            if get_value_from_env("LIMIT_TOKEN_USAGE_PER_USER", "False", bool):
                if ((users_daily_used > users_daily_limit) or (users_monthly_used > users_monthly_limit)) and not is_neo4j_user:
                    raise LLMGraphBuilderException(
                        "Token usage limit exceeded. Please contact the team to increase your limit."
                    )
            logging.info(
                "Precheck passed:  daily=%s/%s, monthly=%s/%s",
                users_daily_used, users_daily_limit, users_monthly_used, users_monthly_limit
            )
            return None
        
        if not normalized_email and not normalized_db_url:
            raise ValueError("Either email or db_url must be provided for token tracking.")

        token_uri = get_value_from_env("TOKEN_TRACKER_DB_URI")
        token_user = get_value_from_env("TOKEN_TRACKER_DB_USERNAME")
        token_password = get_value_from_env("TOKEN_TRACKER_DB_PASSWORD")
        token_database = get_value_from_env("TOKEN_TRACKER_DB_DATABASE", "neo4j")
        credentials = Neo4jCredentials(uri=token_uri, userName=token_user, password=token_password, database=token_database)
        if not all([token_uri, token_user, token_password]):
            raise EnvironmentError("Neo4j credentials are not set properly.")

        graph = create_graph_database_connection(credentials)
        daily_tokens_limit = get_value_from_env("DAILY_TOKENS_LIMIT", "250000", "int")
        monthly_tokens_limit = get_value_from_env("MONTHLY_TOKENS_LIMIT", "1000000", "int")
        auth_required = get_value_from_env("AUTHENTICATION_REQUIRED", False, bool)

        params = {
            "email": normalized_email,
            "db_url": normalized_db_url,
            "usage": usage,
            "lastUsedModel": last_used_model or "",
            "is_neo4j_user": is_neo4j_user,
            "daily_tokens_limit": daily_tokens_limit,
            "monthly_tokens_limit": monthly_tokens_limit,
            "operation_type": operation_type,
        }

        if auth_required:
            if not normalized_email:
                raise ValueError("Email is required for token tracking when authentication is required.")
            merge_query = """
            MERGE (u:User {email: $email})
            ON CREATE SET
                u.db_url = $db_url,
                u.is_neo4j_user = $is_neo4j_user,
                u.daily_tokens_limit = $daily_tokens_limit,
                u.monthly_tokens_limit = $monthly_tokens_limit,
                u.daily_tokens_used = $usage,
                u.monthly_tokens_used = $usage,
                u.total_tokens_used = $usage,
                u.lastUsedModel = $lastUsedModel,
                u.lastOperationUsage = $usage,
                u.createdAt = datetime(),
                u.updatedAt = datetime()
            ON MATCH SET
                u.db_url = coalesce(u.db_url, $db_url),
                u.updatedAt = datetime()
            RETURN u
            """
            result = graph.query(merge_query, params)
        else:
            if not normalized_db_url:
                raise ValueError("db_url is required for token tracking when authentication is not required.")
            params["email"] = "local_user"
            merge_query = """
            MERGE (u:User {db_url: $db_url})
            ON CREATE SET
                u.email = $email,
                u.is_neo4j_user = $is_neo4j_user,
                u.daily_tokens_limit = $daily_tokens_limit,
                u.monthly_tokens_limit = $monthly_tokens_limit,
                u.daily_tokens_used = $usage,
                u.monthly_tokens_used = $usage,
                u.total_tokens_used = $usage,
                u.lastUsedModel = $lastUsedModel,
                u.lastOperationUsage = $usage,
                u.createdAt = datetime(),
                u.updatedAt = datetime()
            ON MATCH SET
                u.updatedAt = datetime()
            RETURN u
            """
            result = graph.query(merge_query, params)

        if auth_required:
            update_query = """
            MATCH (u:User {email: $email})
            SET u.lastOperationUsage   = $usage,
                u.daily_tokens_used   = coalesce(u.daily_tokens_used, 0) + $usage,
                u.monthly_tokens_used = coalesce(u.monthly_tokens_used, 0) + $usage,
                u.total_tokens_used   = coalesce(u.total_tokens_used, 0) + $usage,
                u.lastUsedModel       = $lastUsedModel,
                u.is_neo4j_user       = $is_neo4j_user,
                u.updatedAt           = datetime(),
                u.files_processed     = CASE 
                    WHEN coalesce(u.files_processed, NULL) IS NULL AND $usage > 0 THEN 1
                    WHEN $operation_type = 'extraction' AND $usage > 0 THEN coalesce(u.files_processed, 0) + 1
                    ELSE u.files_processed END
            RETURN
                u.total_tokens_used    AS latestUsage,
                u.lastOperationUsage   AS lastOperationUsage,
                u.daily_tokens_used    AS daily_tokens_used,
                u.monthly_tokens_used  AS monthly_tokens_used,
                u.daily_tokens_limit   AS daily_tokens_limit,
                u.monthly_tokens_limit AS monthly_tokens_limit
            """
            result = graph.query(update_query, params)
        else:
            update_query = """
            MATCH (u:User {db_url: $db_url})
            SET u.lastOperationUsage   = $usage,
                u.daily_tokens_used   = coalesce(u.daily_tokens_used, 0) + $usage,
                u.monthly_tokens_used = coalesce(u.monthly_tokens_used, 0) + $usage,
                u.total_tokens_used   = coalesce(u.total_tokens_used, 0) + $usage,
                u.lastUsedModel       = $lastUsedModel,
                u.is_neo4j_user       = $is_neo4j_user,
                u.updatedAt           = datetime(),
                u.files_processed     = CASE 
                    WHEN coalesce(u.files_processed, NULL) IS NULL AND $usage > 0 THEN 1
                    WHEN $operation_type = 'extraction' AND $usage > 0 THEN coalesce(u.files_processed, 0) + 1
                    ELSE u.files_processed END
            RETURN
                u.total_tokens_used    AS latestUsage,
                u.lastOperationUsage   AS lastOperationUsage,
                u.daily_tokens_used    AS daily_tokens_used,
                u.monthly_tokens_used  AS monthly_tokens_used,
                u.daily_tokens_limit   AS daily_tokens_limit,
                u.monthly_tokens_limit AS monthly_tokens_limit
            """
            result = graph.query(update_query, params)
        if result and "latestUsage" in result[0]:
            daily_tokens_limit = result[0].get("daily_tokens_limit", 0)
            monthly_tokens_limit = result[0].get("monthly_tokens_limit", 0)
            daily_tokens_used = result[0].get("daily_tokens_used", 0)
            monthly_tokens_used = result[0].get("monthly_tokens_used", 0)
            logging.info("Token usage for user before limit check: daily_used=%s monthly_used=%s", daily_tokens_used, monthly_tokens_used)
            logging.info("Token limits for user: daily_limit=%s monthly_limit=%s", daily_tokens_limit, monthly_tokens_limit)
            logging.info("Is Neo4j user: %s", is_neo4j_user)
            if get_value_from_env("LIMIT_TOKEN_USAGE_PER_USER", "False", "bool"): 
                if ((daily_tokens_used > daily_tokens_limit) or (monthly_tokens_used > monthly_tokens_limit)) and not is_neo4j_user:
                    raise LLMGraphBuilderException(
                        "Token usage limit exceeded. Please contact the team to increase your limit."
                    )
            logging.info(
                "Updated token usage for user: "
                "latest=%s last_op=%s daily_used=%s monthly_used=%s",
                result[0]["latestUsage"],
                result[0].get("lastOperationUsage", 0),
                result[0].get("daily_tokens_used", 0),
                result[0].get("monthly_tokens_used", 0),
            )
            return result[0]["latestUsage"]

        logging.error("No matching User found or failed to fetch updated token usage. Result: %s", result)
        raise RuntimeError("User not found or failed to fetch updated token usage.")

    except Exception as e:
        logging.error(
            "Error in track_token_usage for identity %s: %s",
            email or uri,
            e,
            exc_info=True,
        )
        raise


def get_remaining_token_limits(email: str, uri: str) -> dict:
    """
    Returns the remaining daily and monthly token limits for a user, given email and/or uri.
    """
    try:
        normalized_email = (email or "").strip().lower() or None

        normalized_db_url = (uri or "").strip() or None
        logging.info(f"Fetching remaining token limits for email: {normalized_email}, uri: {normalized_db_url}")
        if not normalized_email and not normalized_db_url:
            raise ValueError("Either email or db_url must be provided for token tracking.")

        token_uri = get_value_from_env("TOKEN_TRACKER_DB_URI")
        token_user = get_value_from_env("TOKEN_TRACKER_DB_USERNAME")
        token_password = get_value_from_env("TOKEN_TRACKER_DB_PASSWORD")
        token_database = get_value_from_env("TOKEN_TRACKER_DB_DATABASE", "neo4j")
        if not all([token_uri, token_user, token_password]):
            raise EnvironmentError("Neo4j credentials are not set properly.")

        credentials = Neo4jCredentials(uri=token_uri, userName=token_user, password=token_password, database=token_database)
        graph = create_graph_database_connection(credentials)

        auth_required = get_value_from_env("AUTHENTICATION_REQUIRED", False, bool)
        user_node = None
        logging.info(f"Authentication required: {auth_required}")
        if auth_required:
            logging.info("Looking up user by email for token limits")
            if not normalized_email:
                raise ValueError("Email is required for token lookup when authentication is required.")
            result = graph.query(
                "MATCH (u:User {email: $email}) RETURN u", {"email": normalized_email}
            )
            logging.info(f"Query result for user lookup: {result}")
            if result and result[0].get("u"):
                user_node = result[0]["u"]
        else:
            logging.info("Looking up user by db_url for token limits")
            if not normalized_db_url:
                raise ValueError("db_url is required for token lookup when authentication is not required.")
            result = graph.query(
                "MATCH (u:User {db_url: $db_url}) RETURN u", {"db_url": normalized_db_url}
            )
            logging.info(f"Query result for user lookup: {result}")
            if result and result[0].get("u"):
                user_node = result[0]["u"]

        daily_tokens_limit = get_value_from_env("DAILY_TOKENS_LIMIT", "250000", "int")
        monthly_tokens_limit = get_value_from_env("MONTHLY_TOKENS_LIMIT", "1000000", "int")
        daily_tokens_used = 0
        monthly_tokens_used = 0
        if user_node:
            daily_tokens_limit = user_node.get("daily_tokens_limit", daily_tokens_limit)
            monthly_tokens_limit = user_node.get("monthly_tokens_limit", monthly_tokens_limit)
            daily_tokens_used = user_node.get("daily_tokens_used", 0)
            monthly_tokens_used = user_node.get("monthly_tokens_used", 0)


        return {
            "daily_remaining": max(daily_tokens_limit - daily_tokens_used, 0),
            "monthly_remaining": max(monthly_tokens_limit - monthly_tokens_used, 0),
            "daily_limit": daily_tokens_limit,
            "monthly_limit": monthly_tokens_limit,
            "daily_used": daily_tokens_used,
            "monthly_used": monthly_tokens_used,
        }
    except Exception as e:
        logging.warning(
            "Unable to fetch token limits for identity %s: %s",
            email or uri,
            e,
        )
        return {
            "daily_remaining": None,
            "monthly_remaining": None,
            "daily_limit": None,
            "monthly_limit": None,
            "daily_used": None,
            "monthly_used": None,
        }

def get_user_embedding_model(email: str, uri: str, config: Optional[EmbeddingConfig] = None) -> tuple:
    """
    Retrieve the embedding provider and model for a user.

    Priority:
    1. config parameter (frontend-provided EmbeddingConfig)
    2. Environment variables EMBEDDING_PROVIDER / EMBEDDING_MODEL
    3. User node in token-tracker DB (when TRACK_USER_USAGE is enabled)
    4. Default sentence-transformer values

    Returns:
        tuple: (embedding_provider, embedding_model, embedding_dimension, allow_embedding_change)
    """
    allow_embedding_change = False
    try:
        # --- Priority 1: Frontend-provided config ---
        if config:
            if not config.provider or not config.model:
                raise ValueError("Embedding config must have provider and model")
            embedding_provider = config.provider
            embedding_model = config.model
            logging.info("Using frontend-provided embedding config: provider=%s, model=%s", embedding_provider, embedding_model)
            embedding_dimension = get_embedding_dimension(embedding_provider, embedding_model)
            return embedding_provider, embedding_model, embedding_dimension, allow_embedding_change

        # --- Priority 2 & 3: Environment / DB lookup (existing logic) ---
        logging.info("Fetching user embedding model")
        allow_embedding_change = False
        track_user_usage = get_value_from_env("TRACK_USER_USAGE", "false", bool)
        logging.info("Track user usage: %s", track_user_usage)
        if not track_user_usage:
            embedding_provider = get_value_from_env("EMBEDDING_PROVIDER","sentence-transformer")
            embedding_model = get_value_from_env("EMBEDDING_MODEL","all-MiniLM-L6-v2")
            logging.info("Using default embedding provider: %s, model: %s", embedding_provider, embedding_model)
            if not embedding_provider or not embedding_model:
                raise EnvironmentError("EMBEDDING_PROVIDER and EMBEDDING_MODEL environment variables must be set")
            embedding_dimension = get_embedding_dimension(embedding_provider, embedding_model)
            return embedding_provider, embedding_model, embedding_dimension, allow_embedding_change
        else:
            token_uri = get_value_from_env("TOKEN_TRACKER_DB_URI")
            token_user = get_value_from_env("TOKEN_TRACKER_DB_USERNAME")
            token_password = get_value_from_env("TOKEN_TRACKER_DB_PASSWORD")
            token_database = get_value_from_env("TOKEN_TRACKER_DB_DATABASE", "neo4j")
            if not all([token_uri, token_user, token_password]):
                allow_embedding_change = False        
                raise EnvironmentError("Neo4j credentials are not set properly.")
            
        logging.info("Allow embedding change: %s", allow_embedding_change)
        allow_embedding_change = True
        logging.info("Allow embedding change set to: %s", allow_embedding_change)
        normalized_email = (email or "").strip().lower() or None
        normalized_db_url = (uri or "").strip() or None
        if not normalized_email and not normalized_db_url:
            raise ValueError("Either email or db_url must be provided for fetching embedding model.")

        credentials = Neo4jCredentials(uri=token_uri, userName=token_user, password=token_password, database=token_database)
        graph = create_graph_database_connection(credentials)
        logging.info("Graph database connection created successfully")
        auth_required = get_value_from_env("AUTHENTICATION_REQUIRED", False, bool)
        logging.info("Authentication required: %s", auth_required)
        user_node = None
        if auth_required:
            result = graph.query(
                "MATCH (u:User {email: $email}) RETURN u", {"email": normalized_email}
            )
            
            if result and result[0].get("u"):
                user_node = result[0]["u"]
                logging.info("User node found for email: %s", normalized_email)
        else:
            result = graph.query(
                "MATCH (u:User {db_url: $db_url}) RETURN u", {"db_url": normalized_db_url}
            )
            if result and result[0].get("u"):
                user_node = result[0]["u"]
                logging.info("User node found for db_url: %s", normalized_db_url)

        if user_node:
            embedding_provider = user_node.get("embedding_provider")
            embedding_model = user_node.get("embedding_model")
            embedding_dimension = user_node.get("embedding_dimension")
            if embedding_provider and embedding_model and embedding_dimension is not None:
                logging.info("Returning user embedding model: provider=%s, model=%s, dimension=%s", embedding_provider, embedding_model, embedding_dimension)
                return embedding_provider, embedding_model, embedding_dimension, allow_embedding_change

        logging.info("Returning default embedding model")
        return "sentence-transformer", "all-MiniLM-L6-v2", 384, allow_embedding_change
    except Exception as e:
        logging.error(f"Error in get_user_embedding_model for email {email}: {e}")
        return "sentence-transformer", "all-MiniLM-L6-v2", 384, False

def change_user_embedding_model(email:str, uri:str, new_embedding_provider: str, new_embedding_model: str, progress_callback=None) -> dict:
    """
    Update the User node's embedding_provider and embedding_model properties.
    If the embedding dimension changes, drop the vector index in the connected DB.
    Args:
        email (str): User's email
        uri (str): URI of the connected DB (not the token tracker DB)
        new_embedding_provider (str): New embedding provider
        new_embedding_model (str): New embedding model
        progress_callback (callable, optional): Callback for progress updates.
    Returns:
        dict: with status, message and other details.
    """
    try:
        normalized_email = (email or "").strip().lower() or None
        normalized_db_url = (uri or "").strip() or None
        if not normalized_email and not normalized_db_url:
            raise ValueError("Either email or db_url must be provided for changing embedding model.")

        token_uri = get_value_from_env("TOKEN_TRACKER_DB_URI")
        token_user = get_value_from_env("TOKEN_TRACKER_DB_USERNAME")
        token_password = get_value_from_env("TOKEN_TRACKER_DB_PASSWORD")
        token_database = get_value_from_env("TOKEN_TRACKER_DB_DATABASE", "neo4j")
        if not all([token_uri, token_user, token_password]):
            return {"status": "Failed", "message": "Token tracker DB credentials are not set properly."}

        tracker_credentials = Neo4jCredentials(uri=token_uri, userName=token_user, password=token_password, database=token_database)
        tracker_graph = create_graph_database_connection(tracker_credentials)

        auth_required = get_value_from_env("AUTHENTICATION_REQUIRED", False, bool)
        user_node = None
        result = None
        if auth_required:
            if not normalized_email:
                return {"status": "Failed", "message": "Email is required to update embedding model when authentication is required."}
            result = tracker_graph.query(
                "MATCH (u:User {email: $email}) RETURN u", {"email": normalized_email}
            )
        else:
            if not normalized_db_url:
                return {"status": "Failed", "message": "db_url is required to update embedding model when authentication is not required."}
            result = tracker_graph.query(
                "MATCH (u:User {db_url: $db_url}) RETURN u", {"db_url": normalized_db_url}
            )
        if result and result[0].get("u"):
            user_node = result[0]["u"]
            
        old_dimension = user_node.get("embedding_dimension") if user_node else 384
        new_dimension = get_embedding_dimension(new_embedding_provider, new_embedding_model)
        if auth_required:
            update_query = """
            MATCH (u:User {email: $email})
            SET u.embedding_provider = $embedding_provider, u.embedding_model = $embedding_model, u.embedding_dimension = $embedding_dimension, u.updatedAt = datetime()
            RETURN u
            """
            tracker_graph.query(update_query, {"email": normalized_email, "embedding_provider": new_embedding_provider, "embedding_model": new_embedding_model, "embedding_dimension": new_dimension})
        else:
            update_query = """
            MATCH (u:User {db_url: $db_url})
            SET u.embedding_provider = $embedding_provider, u.embedding_model = $embedding_model, u.embedding_dimension = $embedding_dimension, u.updatedAt = datetime()
            RETURN u
            """
            tracker_graph.query(update_query, {"db_url": normalized_db_url, "embedding_provider": new_embedding_provider, "embedding_model": new_embedding_model, "embedding_dimension": new_dimension})
        
        change_index = False
        if old_dimension != new_dimension:
            change_index = True
        return {
            "status": "Success",
            "change_index": change_index, 
            "new_embedding_provider": new_embedding_provider, 
            "new_embedding_model": new_embedding_model, 
            "new_dimension": new_dimension
        }
    except Exception as e:
        logging.error(f"Error in change_user_embedding_model for email {email}: {e}")
        return {"status": "Failed", "message": str(e)}
    