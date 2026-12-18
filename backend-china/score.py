import asyncio
import base64
import gc
import json
import logging
import os
import re
import sys
import time
from datetime import datetime, timezone
from typing import List

# Configure tiktoken cache before importing anything that uses it
if getattr(sys, 'frozen', False):
    # Running in PyInstaller bundle
    bundle_dir = sys._MEIPASS
    tiktoken_cache_dir = os.path.join(bundle_dir, 'tiktoken_cache')
    os.environ['TIKTOKEN_CACHE_DIR'] = tiktoken_cache_dir
    print(f"tiktoken cache dir: {tiktoken_cache_dir}")

# Set HuggingFace offline mode and mirror early to prevent network timeouts
os.environ.setdefault('HF_ENDPOINT', 'https://hf-mirror.com')
os.environ.setdefault('HF_HUB_OFFLINE', '0')
os.environ.setdefault('TRANSFORMERS_OFFLINE', '0')

import uvicorn
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Request, UploadFile, Body
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi_health import health
from google.oauth2.credentials import Credentials
from langchain_neo4j import Neo4jGraph
from sse_starlette.sse import EventSourceResponse
from starlette.middleware.sessions import SessionMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from src.QA_integration import QA_RAG, clear_chat_history, get_chat_history
from src.llm import parse_llm_config
from src.api_response import create_api_response
from src.auth_middleware import BearerAuthMiddleware
from src.chunkid_entities import get_entities_from_chunkids
from src.communities import create_communities
from src.entities.source_extract_params import SourceScanExtractParams, get_source_scan_extract_params
from src.entities.user_credential import Neo4jCredentials, get_neo4j_credentials, get_neo4j_credentials_from_session
from src.graphDB_dataAccess import graphDBdataAccess
from src.graph_query import get_chunktext_results, get_graph_results, visualize_schema
from src.logger import CustomLogger
from src.main import (
    connection_check_and_get_vector_dimensions,
    create_source_node_graph_web_url,
    create_graph_database_connection,
    extract_graph_from_file_local_file,
    extract_graph_from_web_page, failed_file_process, get_labels_and_relationtypes, get_source_list_from_graph,
    manually_cancelled_job, populate_graph_schema_from_text, set_status_retry, update_graph, upload_file
)
from src.neighbours import get_neighbour_nodes
from src.post_processing import create_entity_embedding, create_vector_fulltext_indexes, graph_schema_consolidation
from src.ragas_eval import get_additional_metrics, get_ragas_metrics
from src.shared.common_fn import formatted_time, get_value_from_env, get_remaining_token_limits, get_user_embedding_model, change_user_embedding_model
from src.shared.llm_graph_builder_exception import LLMGraphBuilderException
from Secweb.XContentTypeOptions import XContentTypeOptions
from Secweb.XFrameOptions import XFrame

load_dotenv(override=True)

logger = CustomLogger()
CHUNK_DIR = os.path.join(os.path.dirname(__file__), "chunks")
MERGED_DIR = os.path.join(os.path.dirname(__file__), "merged_files")
ALLOWED_FRONTEND_ORIGINS = get_value_from_env("ALLOWED_FRONTEND_ORIGINS", "*", str).split(",")

def sanitize_filename(filename: str) -> str:
    """Sanitize a filename to prevent directory traversal."""
    filename = filename.strip()                              # trim leading/trailing whitespace
    filename = os.path.basename(filename)
    filename = os.path.normpath(filename)
    filename = filename.replace("\x00", "")
    if not filename or filename in (".", "..") or "/" in filename or "\\" in filename:
        raise ValueError("Invalid file name")
    return filename


def sanitize_upload_id(upload_id: str) -> str:
    """Validate the per-upload-attempt id used to namespace chunk staging directories."""
    if not upload_id or not re.fullmatch(r"[A-Za-z0-9-]{1,100}", upload_id):
        raise ValueError("Invalid upload id")
    return upload_id


def validate_file_path(directory: str, filename: str) -> str:
    """Validate that the file path is within the given directory."""
    file_path = os.path.join(directory, filename)
    abs_directory = os.path.abspath(directory)
    abs_file_path = os.path.abspath(file_path)
    if not abs_file_path.startswith(abs_directory):
        raise ValueError("Invalid file path")
    return abs_file_path


def healthy_condition() -> dict:
    """Return a healthy status for health check."""
    return {"healthy": True}


def healthy() -> bool:
    """Return True for health check."""
    return True


def sick() -> bool:
    """Return False for health check."""
    return False


class CustomGZipMiddleware:
    """Custom GZip middleware to compress responses for specific paths."""

    def __init__(self, app: ASGIApp, paths: List[str], minimum_size: int = 1000, compresslevel: int = 5):
        self.app = app
        self.paths = paths
        self.minimum_size = minimum_size
        self.compresslevel = compresslevel

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope["path"]
        should_compress = any(path.startswith(gzip_path) for gzip_path in self.paths)
        if not should_compress:
            return await self.app(scope, receive, send)
        gzip_middleware = GZipMiddleware(
            app=self.app,
            minimum_size=self.minimum_size,
            compresslevel=self.compresslevel
        )
        await gzip_middleware(scope, receive, send)


app = FastAPI()
app.add_middleware(XContentTypeOptions)
app.add_middleware(XFrame, Option={'X-Frame-Options': 'DENY'})
app.add_middleware(
    CustomGZipMiddleware,
    minimum_size=1000,
    compresslevel=5,
    paths=[
        "/sources_list", "/url/scan", "/extract", "/chat_bot", "/chunk_entities", "/get_neighbours", "/graph_query",
        "/schema", "/populate_graph_schema", "/get_unconnected_nodes_list", "/get_duplicate_nodes", "/fetch_chunktext",
        "/schema_visualization"
    ]
)
# Added before CORSMiddleware so CORS wraps it and 401 responses carry CORS headers
app.add_middleware(BearerAuthMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(SessionMiddleware, secret_key=os.urandom(24))
app.add_api_route("/health", health([healthy_condition, healthy]))


@app.get("/verify_auth")
async def verify_auth(request: Request):
    """Lightweight auth pre-flight: BearerAuthMiddleware validates the token before this
    handler runs, so reaching it means the caller is authenticated (or auth is disabled)."""
    email = getattr(request.state, "token_email", None)
    return create_api_response("Success", message="Token verified", data={"email": email})


@app.post("/url/scan")
async def create_source_knowledge_graph_url(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    params: SourceScanExtractParams = Depends(get_source_scan_extract_params)
):
    """Create a source node in the knowledge graph from a given URL or bucket."""
    try:
        start = time.time()
        source = params.source_url if params.source_url is not None else params.wiki_query
        graph = create_graph_database_connection(credentials)
        if params.source_type == 'web-url':
            lst_file_name, success_count, failed_count = await asyncio.to_thread(
                create_source_node_graph_web_url, graph, params)
        else:
            return create_api_response('Failed', message='source_type is other than accepted source')

        message = f"Source Node created successfully for source type: {params.source_type} and source: {source}"
        end = time.time()
        elapsed_time = end - start
        json_obj = {
            'api_name': 'url_scan',
            'db_url': credentials.uri,
            'url_scanned_file': lst_file_name,
            'source_url': params.source_url,
            'wiki_query': params.wiki_query,
            'logging_time': formatted_time(datetime.now(timezone.utc)),
            'elapsed_api_time': f'{elapsed_time:.2f}',
            'userName': credentials.userName,
            'database': credentials.database,
            'model': params.model,
            'source_type': params.source_type,
            'email': credentials.email
        }
        logger.log_struct(json_obj, "INFO")
        result = {'elapsed_api_time': f'{elapsed_time:.2f}'}
        return create_api_response("Success", message=message, success_count=success_count, failed_count=failed_count, file_name=lst_file_name, data=result)
    except LLMGraphBuilderException as e:
        error_details = str(e)
        message = f"Unable to create source node for source type: {params.source_type} and source: {source} due to {error_details[:100]}"
        # Set the status "Success" becuase we are treating these error already handled by application as like custom errors.
        json_obj = {'error_message':message, 'error': error_details, 'status':'Success','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database,'success_count':1, 'source_type': params.source_type, 'source_url':params.source_url, 'wiki_query':params.wiki_query, 'logging_time': formatted_time(datetime.now(timezone.utc)),'email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        logging.exception(f'File Failed in upload: {error_details}')
        return create_api_response('Failed',message=message,error=error_details,file_source=params.source_type)
    except Exception as e:
        error_details = str(e)
        message = f"Unable to create source node for source type: {params.source_type} and source: {source} due to {error_details[:100]}"
        json_obj = {'error_message':message, 'error': error_details, 'status':'Failed','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database,'failed_count':1, 'source_type': params.source_type, 'source_url':params.source_url, 'wiki_query':params.wiki_query, 'logging_time': formatted_time(datetime.now(timezone.utc)),'email':credentials.email}
        logger.log_struct(json_obj, "ERROR")
        logging.exception(f'Exception Stack trace upload: {error_details}')
        return create_api_response('Failed',message=message,error=error_details,file_source=params.source_type)
    finally:
        gc.collect()

@app.post("/extract")
async def extract_knowledge_graph_from_file(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    params: SourceScanExtractParams = Depends(get_source_scan_extract_params)
):
    """Extract a knowledge graph from a file or URL source."""
    try:
        start_time = time.time()
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)

        if params.source_type == 'local file':
            file_name = sanitize_filename(params.file_name)
            params.file_name = file_name
            merged_file_path = validate_file_path(MERGED_DIR, file_name)
        
        auth_required = get_value_from_env("AUTHENTICATION_REQUIRED", False, bool)
        if auth_required:
            if not getattr(credentials, "email", None) or not getattr(credentials, "uri", None):
                error_message = "Authentication required: Your session is missing required credentials. Please log in again to continue."
                raise LLMGraphBuilderException(error_message)
            
        if params.source_type == 'local file':
            uri_latency, result = await extract_graph_from_file_local_file(credentials, params, merged_file_path)
        elif params.source_type == 'web-url':
            uri_latency, result = await extract_graph_from_web_page(credentials, params)
        else:
            return create_api_response('Failed', message='source_type is other than accepted source')
        extract_api_time = time.time() - start_time
        json_obj = result.copy()
        if result is not None:
            logging.info("Going for counting nodes and relationships in extract")
            count_node_time = time.time()
            graph = create_graph_database_connection(credentials)   
            graphDb_data_Access = graphDBdataAccess(graph)
            count_response = graphDb_data_Access.update_node_relationship_count(params.file_name)
            logging.info("Nodes and Relationship Counts updated")
            if count_response :
                result['chunkNodeCount'] = count_response[params.file_name].get('chunkNodeCount',"0")
                result['chunkRelCount'] =  count_response[params.file_name].get('chunkRelCount',"0")
                result['entityNodeCount']=  count_response[params.file_name].get('entityNodeCount',"0")
                result['entityEntityRelCount']=  count_response[params.file_name].get('entityEntityRelCount',"0")
                result['communityNodeCount']=  count_response[params.file_name].get('communityNodeCount',"0")
                result['communityRelCount']= count_response[params.file_name].get('communityRelCount',"0")
                result['nodeCount'] = count_response[params.file_name].get('nodeCount',"0")
                result['relationshipCount']  = count_response[params.file_name].get('relationshipCount',"0")
                logging.info(f"counting completed in {(time.time()-count_node_time):.2f}")

            json_obj['db_url'] = credentials.uri
            json_obj['api_name'] = 'extract'
            json_obj['source_url'] = params.source_url
            json_obj['wiki_query'] = params.wiki_query
            json_obj['source_type'] = params.source_type
            json_obj['logging_time'] = formatted_time(datetime.now(timezone.utc))
            json_obj['elapsed_api_time'] = f'{extract_api_time:.2f}'
            json_obj['userName'] = credentials.userName
            json_obj['database'] = credentials.database
            json_obj['email'] = credentials.email
            json_obj['model'] = params.model
        logger.log_struct(json_obj, "INFO")
        result.update(uri_latency)
        logging.info(f"extraction completed in {extract_api_time:.2f} seconds for file name {params.file_name}")
        return create_api_response('Success', data=result, file_source= params.source_type)
    except LLMGraphBuilderException as e:
        error_details = str(e)
        error_message = f"Failed To Process File:{params.file_name} or LLM Unable To Parse Content due to {error_details[:100]}"
        graph = create_graph_database_connection(credentials)   
        graphDb_data_Access = graphDBdataAccess(graph)
        graphDb_data_Access.update_exception_db(params.file_name,error_message, params.retry_condition)
        if params.source_type == 'local file':
            failed_file_process(credentials.uri,params.file_name, merged_file_path)
        node_detail = graphDb_data_Access.get_current_status_document_node(params.file_name)
        # Set the status "Completed" in logging becuase we are treating these error already handled by application as like custom errors.
        json_obj = {'api_name':'extract','message':error_message,'file_created_at':formatted_time(node_detail[0]['created_time']),'error_message':error_message, 'filename': params.file_name,'status':'Completed',
                    'db_url':credentials.uri,'model': params.model, 'userName':credentials.userName, 'database':credentials.database,'failed_count':1, 'source_type': params.source_type, 'source_url':params.source_url, 'wiki_query':params.wiki_query, 'logging_time': formatted_time(datetime.now(timezone.utc)),'email':credentials.email}
        if "Token usage limit exceeded" in error_message:
            logger.log_struct(json_obj, "WARNING")
        else:
            json_obj['error_details'] = error_details
            logger.log_struct(json_obj, "ERROR")
        error_details = str(e)
        logging.exception(f'File Failed in extraction: {error_details}')
        return create_api_response("Failed", message = error_message, error=error_details, file_name=params.file_name)
    except Exception as e:
        error_details = str(e)
        message=f"Failed To Process File:{params.file_name} or LLM Unable To Parse Content due to {error_details[:100]}"
        graph = create_graph_database_connection(credentials)   
        graphDb_data_Access = graphDBdataAccess(graph)
        graphDb_data_Access.update_exception_db(params.file_name,message, params.retry_condition)
        if params.source_type == 'local file':
            failed_file_process(credentials.uri,params.file_name, merged_file_path)
        node_detail = graphDb_data_Access.get_current_status_document_node(params.file_name)

        json_obj = {'api_name':'extract','message':message,'error':error_details,'file_created_at':formatted_time(node_detail[0]['created_time']),'error_message':message, 'filename': params.file_name,'status':'Failed',
                    'db_url':credentials.uri,'model': params.model, 'userName':credentials.userName, 'database':credentials.database,'failed_count':1, 'source_type': params.source_type, 'source_url':params.source_url, 'wiki_query':params.wiki_query, 'logging_time': formatted_time(datetime.now(timezone.utc)),'email':credentials.email}
        logger.log_struct(json_obj, "ERROR")
        logging.exception(f'File Failed in extraction: {error_details}')
        return create_api_response('Failed', message=message, error=error_details, file_name = params.file_name)
    finally:
        gc.collect()
            
@app.post("/sources_list")
async def get_source_list(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    skip: int = Form(0),
    limit: int = Form(100),
    sort_by: str = Form("updatedAt"),
    sort_order: str = Form("desc"),
    search: str = Form(None),
    status_filter: str = Form(None),
    tag_filter: str = Form(None)
):
    """Get the list of sources already present in the database (with pagination, sorting, filtering)."""
    try:
        start = time.time()
        result, total = await asyncio.to_thread(
            get_source_list_from_graph, credentials, skip, limit,
            sort_by, sort_order, search, status_filter, tag_filter
        )
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'sources_list','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return {
            "status": "Success",
            "data": result,
            "total": total,
            "skip": skip,
            "limit": limit,
            "sort_by": sort_by,
            "sort_order": sort_order,
            "message": f"Total elapsed API time {elapsed_time:.2f}"
        }
    except Exception as e:
        job_status = "Failed"
        message="Unable to fetch source list"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")

@app.post("/post_processing")
async def post_processing(credentials: Neo4jCredentials = Depends(get_neo4j_credentials), tasks=Form(None), embedding_provider=Form(None), embedding_model=Form(None)):
    """Run post-processing tasks on the graph database."""
    try:
        graph = create_graph_database_connection(credentials)
        auth_required = get_value_from_env("AUTHENTICATION_REQUIRED", False, bool)
        if auth_required:
            if not getattr(credentials, "email", None) or not getattr(credentials, "uri", None):
                error_message = "Authentication required: Your session is missing required credentials. Please log in again to continue."
                raise Exception(error_message)
        tasks = set(map(str.strip, json.loads(tasks)))
        api_name = 'post_processing'
        count_response = []
        start = time.time()
        if "materialize_text_chunk_similarities" in tasks:
            await asyncio.to_thread(update_graph, graph, embedding_provider, embedding_model)
            api_name = 'post_processing/update_similarity_graph'
            logging.info('Updated KNN Graph')

        if "enable_hybrid_search_and_fulltext_search_in_bloom" in tasks:
            await asyncio.to_thread(create_vector_fulltext_indexes, credentials, embedding_provider, embedding_model)
            api_name = 'post_processing/enable_hybrid_search_and_fulltext_search_in_bloom'
            logging.info('Full Text index created')

        if get_value_from_env("ENTITY_EMBEDDING","False","bool") and "materialize_entity_similarities" in tasks:
            await asyncio.to_thread(create_entity_embedding, graph, embedding_provider, embedding_model)
            api_name = 'post_processing/create_entity_embedding'
            logging.info('Entity Embeddings created')

        if "graph_schema_consolidation" in tasks :
            await asyncio.to_thread(graph_schema_consolidation, graph)
            api_name = 'post_processing/graph_schema_consolidation'
            logging.info('Updated nodes and relationship labels')
            
        if "enable_communities" in tasks:
            api_name = 'create_communities'
            await asyncio.to_thread(create_communities, credentials.uri, credentials.userName, credentials.password, credentials.database, credentials.email, embedding_provider, embedding_model)
            logging.info('created communities') 

        graphDb_data_Access = graphDBdataAccess(graph)
        document_name = ""
        count_response = graphDb_data_Access.update_node_relationship_count(document_name)
        if count_response:
            count_response = [{"filename": filename, **counts} for filename, counts in count_response.items()]
            logging.info('Updated source node with community related counts')
        
        end = time.time()
        elapsed_time = end - start
        for task in tasks:
            api_name = "post_processing/" + task
            json_obj = {
                'api_name': api_name,
                'db_url': credentials.uri,
                'userName': credentials.userName,
                'database': credentials.database,
                'logging_time': formatted_time(datetime.now(timezone.utc)),
                'elapsed_api_time': f'{elapsed_time:.2f}',
                'email': credentials.email
            }
            logger.log_struct(json_obj)
        return create_api_response('Success', data=count_response, message='All tasks completed successfully')
    
    except Exception as e:
        job_status = "Failed"
        message = "Unable to complete post processing tasks"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    
    finally:
        gc.collect()
                
_active_chat_tasks: dict = {}

@app.post("/chat_bot")
async def chat_bot(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    model=Form(None),
    question=Form(None),
    document_names=Form(None),
    session_id=Form(None),
    mode=Form(None),
    additional_context=Form(None),
    embedding_provider=Form(None),
    embedding_model=Form(None),
    llm_config=Form(None)
):
    """Run QA chat bot on the graph database."""
    logging.info(f"QA_RAG called at {datetime.now()}")
    qa_rag_start_time = time.time()

    file_context = None
    if additional_context:
        try:
            ctx = json.loads(additional_context)
            extra_text = ctx.get('additionalText', '')
            if extra_text:
                file_context = extra_text
        except (json.JSONDecodeError, TypeError):
            pass

    _active_chat_tasks[session_id] = asyncio.current_task()

    try:
        if mode == "graph":
            graph = create_graph_database_connection(credentials)
            # Force refresh of schema for graph mode
            graph.refresh_schema()
        else:
            graph = create_graph_database_connection(credentials)

        parsed_llm_config = parse_llm_config(llm_config)
        result = await asyncio.to_thread(QA_RAG, graph=graph, model=model, question=question, document_names=document_names, mode=mode, email=credentials.email, uri=credentials.uri, embedding_provider=embedding_provider, embedding_model=embedding_model, file_context=file_context, llm_config=parsed_llm_config)

        total_call_time = time.time() - qa_rag_start_time
        logging.info(f"Total Response time is  {total_call_time:.2f} seconds")
        result["info"]["response_time"] = round(total_call_time, 2)

        json_obj = {'api_name':'chat_bot','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'document_names':document_names,
                             'session_id':session_id, 'mode':mode, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{total_call_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")

        return create_api_response('Success',data=result)
    except asyncio.CancelledError:
        logging.info(f"Chat cancelled for session {session_id}")
        return create_api_response('Success', message='Chat cancelled', data=mode)
    except Exception as e:
        error_details = str(e)
        job_status = "Failed"
        message=f"Unable to get chat response due to {error_details[:100]}"
        logging.exception(f"{message}: {error_details}")
        return create_api_response(job_status,message=message, error=error_details, data=mode)
    finally:
        _active_chat_tasks.pop(session_id, None)
        gc.collect()

@app.post("/chat_cancel")
async def chat_cancel(session_id=Form(None)):
    """Cancel an in-progress chat request."""
    task = _active_chat_tasks.pop(session_id, None)
    if task and not task.done():
        task.cancel()
        return create_api_response('Success', message='Chat cancelled', data=session_id)
    return create_api_response('Success', message='No active task found', data=session_id)

@app.post("/chunk_entities")
async def chunk_entities(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    nodedetails=Form(None),
    entities=Form(),
    mode=Form()
):
    """Extract entities from chunk IDs."""
    try:
        start = time.time()
        result = await asyncio.to_thread(get_entities_from_chunkids,credentials, nodedetails, entities, mode)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'chunk_entities','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'nodedetails':nodedetails,'entities':entities,
                            'mode':mode, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=result,message=f"Total elapsed API time {elapsed_time:.2f}")
    except Exception as e:
        job_status = "Failed"
        message="Unable to extract entities from chunk ids"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()

@app.post("/get_neighbours")
async def get_neighbours(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    elementId=Form(None)
):
    """Get neighbour nodes for a given element ID."""
    try:
        start = time.time()
        result = await asyncio.to_thread(get_neighbour_nodes, credentials, element_id=elementId)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'get_neighbours', 'userName':credentials.userName, 'database':credentials.database,'db_url':credentials.uri, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=result,message=f"Total elapsed API time {elapsed_time:.2f}")
    except Exception as e:
        job_status = "Failed"
        message="Unable to extract neighbour nodes for given element ID"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()

@app.post("/graph_query")
async def graph_query(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    document_names: str = Form(None)
):
    """Query the graph for results based on document names."""
    try:
        start = time.time()
        result = await asyncio.to_thread(
            get_graph_results,
            credentials,
            document_names=document_names
        )
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'graph_query','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'document_names':document_names, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success', data=result,message=f"Total elapsed API time {elapsed_time:.2f}")
    except Exception as e:
        job_status = "Failed"
        message = "Unable to get graph query response"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()
    

@app.post("/chat_history")
async def chat_history(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials)
):
    """Get the persisted chat history for the requesting user."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        result = await asyncio.to_thread(get_chat_history, graph=graph, email=credentials.email, uri=credentials.uri)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'chat_history', 'db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success', data=result)
    except Exception as e:
        job_status = "Failed"
        message="Unable to fetch chat history"
        logging.exception('Exception in chat history')
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()

@app.post("/clear_chat_bot")
async def clear_chat_bot(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    session_id=Form(None)
):
    """Clear chat history for a given session."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        result = await asyncio.to_thread(clear_chat_history, graph=graph, email=credentials.email, uri=credentials.uri)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'clear_chat_bot', 'db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=result)
    except Exception as e:
        job_status = "Failed"
        message="Unable to clear chat History"
        logging.exception('Exception in chat bot')
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()
            
@app.post("/connect")
async def connect(credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
                  embedding_provider=Form(None), embedding_model=Form(None)):
    """Connect to the Neo4j database and check vector dimensions."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        auth_required = get_value_from_env("AUTHENTICATION_REQUIRED", False, bool)
        if auth_required:
            if not getattr(credentials, "email", None) or not getattr(credentials, "uri", None):
                error_message = "Authentication required: Your session is missing required credentials. Please log in to the application."
                raise Exception(error_message)
        
        # Credentials are automatically cached in get_neo4j_credentials dependency
        
        result = await asyncio.to_thread(connection_check_and_get_vector_dimensions, graph, credentials.database, credentials.email, credentials.uri, embedding_provider, embedding_model)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'connect','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'count':1, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        result['elapsed_api_time'] = f'{elapsed_time:.2f}'
        return create_api_response('Success',data=result)
    except Exception as e:
        error_details = str(e)
        job_status = "Failed"
        message=f"Connection failed to connect Neo4j database due to {error_details[:100]}"
        logging.exception(f'Failed to connect Neo4j database: {error_details}')
        return create_api_response(job_status, message=message, error=error_details)

@app.post("/check_vector_index")
async def check_vector_index(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials_from_session)
):
    """检查当前数据库是否有向量索引，返回索引名称和维度信息"""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)

        # 查询向量索引
        result = graph.query("""
            SHOW INDEXES YIELD name, type, labelsOrTypes, properties
            WHERE type = 'VECTOR' OR type = 'vector'
            RETURN name, labelsOrTypes, properties
        """)

        if not result:
            return create_api_response('Success', data={"has_vector_index": False, "dimension": None, "index_name": None})

        index_name = result[0]["name"] if result else None

        # 查询一个 chunk 的 embedding 维度
        chunk_result = graph.query("""
            MATCH (c:Chunk)
            WHERE c.chunk_embedding IS NOT NULL
            RETURN size(c.chunk_embedding) as dimension
            LIMIT 1
        """)

        dimension = None
        if chunk_result:
            dimension = chunk_result[0]["dimension"]

        end = time.time()
        elapsed_time = end - start
        json_obj = {
            'api_name': 'check_vector_index',
            'db_url': credentials.uri,
            'userName': credentials.userName,
            'database': credentials.database,
            'logging_time': formatted_time(datetime.now(timezone.utc)),
            'elapsed_api_time': f'{elapsed_time:.2f}',
            'email': credentials.email
        }
        logger.log_struct(json_obj, "INFO")

        return create_api_response('Success', data={
            "has_vector_index": True,
            "dimension": dimension,
            "index_name": index_name
        })
    except Exception as e:
        error_details = str(e)
        message = "Unable to check vector index"
        logging.exception(message)
        return create_api_response("Failed", message=message, error=error_details)
    finally:
        gc.collect()

@app.post("/upload")
async def upload_large_file_into_chunks(
    file: UploadFile = File(...),
    chunkNumber=Form(None),
    totalChunks=Form(None),
    originalname=Form(None),
    model=Form(None),
    uploadId=Form(None),
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials)
):
    """Upload a large file in chunks and create a source node."""
    try:
        start = time.time()
        originalname = sanitize_filename(originalname)
        upload_id = sanitize_upload_id(uploadId)
        graph = create_graph_database_connection(credentials)
        result = await asyncio.to_thread(upload_file, graph, model, file, chunkNumber, totalChunks, originalname, credentials.uri, CHUNK_DIR, MERGED_DIR, upload_id)
        end = time.time()
        elapsed_time = end - start
        if int(chunkNumber) == int(totalChunks):
            json_obj = {'api_name':'upload','db_url':credentials.uri,'userName':credentials.userName, 'database':credentials.database, 'chunkNumber':chunkNumber,'totalChunks':totalChunks,
                                'filename':originalname,'model':model, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
            logger.log_struct(json_obj, "INFO")
        if int(chunkNumber) == int(totalChunks):
            return create_api_response('Success',data=result, message='Source Node Created Successfully')
        else:
            return create_api_response('Success', message=result)
    except Exception as e:
        message="Unable to upload file in chunks"
        graph = create_graph_database_connection(credentials)   
        graphDb_data_Access = graphDBdataAccess(graph)
        graphDb_data_Access.update_exception_db(originalname, message)
        logging.info(message)
        return create_api_response('Failed', message=message, error="Internal server error", file_name=originalname)
    finally:
        gc.collect()
            
@app.post("/schema")
async def get_structured_schema(credentials: Neo4jCredentials = Depends(get_neo4j_credentials)):
    """Get the structured schema (labels and relation types) from Neo4j."""
    try:
        start = time.time()
        result = await asyncio.to_thread(get_labels_and_relationtypes, credentials)
        end = time.time()
        elapsed_time = end - start
        logging.info(f'Schema result from DB: {result}')
        json_obj = {'api_name':'schema','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success', data=result,message=f"Total elapsed API time {elapsed_time:.2f}")
    except Exception as e:
        message="Unable to get the labels and relationtypes from neo4j database"
        logging.info(message)
        logging.exception('Exception occurred while getting schema')
        return create_api_response("Failed", message=message, error="Internal server error")
    finally:
        gc.collect()
            
@app.get("/update_extract_status/{file_name}")
async def update_extract_status(
    request: Request,
    file_name: str,
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials_from_session)
):
    """Stream updates on extract status for a given file name."""
    async def generate():
        status = ''
        
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        while True:
            try:
                if await request.is_disconnected():
                    logging.info(" SSE Client disconnected")
                    break
                # get the current status of document node
                
                else:
                    result = graphDb_data_Access.get_current_status_document_node(file_name)
                    if len(result) > 0:
                        status = json.dumps({'fileName':file_name, 
                        'status':result[0]['Status'],
                        'processingTime':result[0]['processingTime'],
                        'nodeCount':result[0]['nodeCount'],
                        'relationshipCount':result[0]['relationshipCount'],
                        'model':result[0]['model'],
                        'total_chunks':result[0]['total_chunks'],
                        'fileSize':result[0]['fileSize'],
                        'processed_chunk':result[0]['processed_chunk'],
                        'fileSource':result[0]['fileSource'],
                        'chunkNodeCount' : result[0]['chunkNodeCount'],
                        'chunkRelCount' : result[0]['chunkRelCount'],
                        'entityNodeCount' : result[0]['entityNodeCount'],
                        'entityEntityRelCount' : result[0]['entityEntityRelCount'],
                        'communityNodeCount' : result[0]['communityNodeCount'],
                        'communityRelCount' : result[0]['communityRelCount'],
                        'token_usage' : result[0]['token_usage'],
                        'embedding_model' : result[0]['embedding_model']
                        })
                    yield status
            except asyncio.CancelledError:
                logging.info("SSE Connection cancelled")
    
    return EventSourceResponse(generate(),ping=60)

@app.post("/delete_document_and_entities")
async def delete_document_and_entities(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    filenames=Form(),
    source_types=Form(),
    deleteEntities=Form()
):
    """Delete documents and their entities from the graph database."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        files_list_size = await asyncio.to_thread(graphDb_data_Access.delete_file_from_graph, filenames, source_types, deleteEntities, MERGED_DIR, credentials.uri)
        message = f"Deleted {files_list_size} documents with entities from database"
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'delete_document_and_entities','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'filenames':filenames,'deleteEntities':deleteEntities,
                            'source_types':source_types, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',message=message)
    except Exception as e:
        job_status = "Failed"
        message=f"Unable to delete document {filenames}"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()

@app.get('/document_status/{file_name}')
async def get_document_status(
    file_name: str,
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials_from_session)
):
    """Get the status of a document in the graph database."""
    try:
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        result = graphDb_data_Access.get_current_status_document_node(file_name)
        if len(result) > 0:
            status = {'fileName':file_name, 
                'status':result[0]['Status'],
                'processingTime':result[0]['processingTime'],
                'nodeCount':result[0]['nodeCount'],
                'relationshipCount':result[0]['relationshipCount'],
                'model':result[0]['model'],
                'total_chunks':result[0]['total_chunks'],
                'fileSize':result[0]['fileSize'],
                'processed_chunk':result[0]['processed_chunk'],
                'fileSource':result[0]['fileSource'],
                'chunkNodeCount' : result[0]['chunkNodeCount'],
                'chunkRelCount' : result[0]['chunkRelCount'],
                'entityNodeCount' : result[0]['entityNodeCount'],
                'entityEntityRelCount' : result[0]['entityEntityRelCount'],
                'communityNodeCount' : result[0]['communityNodeCount'],
                'communityRelCount' : result[0]['communityRelCount'],
                'token_usage' : result[0]['token_usage'],
                'embedding_model' : result[0]['embedding_model']
                }
        else:
            status = {'fileName':file_name, 'status':'Failed'}
        logging.info(f'Result of document status in refresh : {result}')
        return create_api_response('Success',message="",file_name=status)
    except Exception as e:
        message="Unable to get the document status"
        logging.exception(message)
        return create_api_response('Failed',message=message, error="Internal server error")
    
@app.post("/cancelled_job")
async def cancelled_job(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    filenames=Form(None),
    source_types=Form(None)
):
    """Cancel a running job for the given filenames and source types."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        result = manually_cancelled_job(graph, filenames, source_types, MERGED_DIR, credentials.uri)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'cancelled_job','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'filenames':filenames,
                            'source_types':source_types, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',message=result)
    except Exception as e:
        job_status = "Failed"
        message="Unable to cancel the running job"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()

@app.post("/populate_graph_schema")
async def populate_graph_schema(
    request: Request,
    input_text=Form(None),
    model=Form(None),
    is_schema_description_checked=Form(None),
    is_local_storage=Form(None)
):
    """Populate the graph schema from input text."""
    try:
        email = getattr(request.state, "token_email", None)
        start = time.time()
        result = populate_graph_schema_from_text(input_text, model, is_schema_description_checked, is_local_storage)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'populate_graph_schema', 'model':model, 'is_schema_description_checked':is_schema_description_checked, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=result)
    except Exception as e:
        job_status = "Failed"
        message="Unable to get the schema from text"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()
        
@app.post("/get_unconnected_nodes_list")
async def get_unconnected_nodes_list(credentials: Neo4jCredentials = Depends(get_neo4j_credentials)):
    """Get the list of unconnected nodes in the graph database."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        nodes_list, total_nodes = graphDb_data_Access.list_unconnected_nodes()
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'get_unconnected_nodes_list','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=nodes_list,message=total_nodes)
    except Exception as e:
        job_status = "Failed"
        message="Unable to get the list of unconnected nodes"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()
        
@app.post("/delete_unconnected_nodes")
async def delete_orphan_nodes(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    unconnected_entities_list=Form()
):
    """Delete unconnected (orphan) nodes from the graph database."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        result = graphDb_data_Access.delete_unconnected_nodes(unconnected_entities_list)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'delete_unconnected_nodes','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database,'unconnected_entities_list':unconnected_entities_list, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=result,message="Unconnected entities delete successfully")
    except Exception as e:
        job_status = "Failed"
        message="Unable to delete the unconnected nodes"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()
        
@app.post("/get_duplicate_nodes")
async def get_duplicate_nodes(credentials: Neo4jCredentials = Depends(get_neo4j_credentials)):
    """Get the list of duplicate nodes in the graph database."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        nodes_list, total_nodes = graphDb_data_Access.get_duplicate_nodes_list()
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'get_duplicate_nodes','db_url':credentials.uri,'userName':credentials.userName, 'database':credentials.database, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=nodes_list, message=total_nodes)
    except Exception as e:
        job_status = "Failed"
        message="Unable to get the list of duplicate nodes"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()
        
@app.post("/merge_duplicate_nodes")
async def merge_duplicate_nodes(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    duplicate_nodes_list=Form()
):
    """Merge duplicate nodes in the graph database."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        result = graphDb_data_Access.merge_duplicate_nodes(duplicate_nodes_list)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'merge_duplicate_nodes','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database,
                            'duplicate_nodes_list':duplicate_nodes_list, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=result,message="Duplicate entities merged successfully")
    except Exception as e:
        job_status = "Failed"
        message="Unable to merge the duplicate nodes"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()
        
@app.post("/drop_create_vector_index")
async def drop_create_vector_index(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    isVectorIndexExist=Form(None),
    embedding_provider=Form(None),
    embedding_model=Form(None)
):
    """Drop and re-create the vector index in the graph database."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        result = graphDb_data_Access.drop_create_vector_index(isVectorIndexExist, embedding_provider, embedding_model)
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'drop_create_vector_index', 'db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database,
                            'isVectorIndexExist':isVectorIndexExist, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',message=result)
    except Exception as e:
        job_status = "Failed"
        message="Unable to drop and re-create vector index with correct dimesion as per application configuration"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()
        
@app.post("/retry_processing")
async def retry_processing(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    file_name=Form(),
    retry_condition=Form()
):
    """Set status to retry for a given file name and condition."""
    try:
        start = time.time()
        graph = create_graph_database_connection(credentials)
        # chunks = execute_graph_query(graph,QUERY_TO_GET_CHUNKS,params={"filename":file_name})
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'retry_processing', 'db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'filename':file_name,'retry_condition':retry_condition,
                            'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        await asyncio.to_thread(set_status_retry, graph,file_name,retry_condition)
        return create_api_response('Success',message=f"Status set to Ready to Reprocess for filename : {file_name}")
    except Exception as e:
        job_status = "Failed"
        message="Unable to set status to Retry"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect()    

@app.post("/fetch_chunktext")
async def fetch_chunktext(
   credentials: Neo4jCredentials = Depends(get_neo4j_credentials),document_name: str = Form(),page_no: int = Form(1)
):
   try:
       start = time.time()
       result = await asyncio.to_thread(
           get_chunktext_results,
           credentials,
           document_name=document_name,
           page_no=page_no
       )
       end = time.time()
       elapsed_time = end - start
       json_obj = {
           'api_name': 'fetch_chunktext',
           'db_url': credentials.uri,
           'userName': credentials.userName,
           'database': credentials.database,
           'document_name': document_name,
           'page_no': page_no,
           'logging_time': formatted_time(datetime.now(timezone.utc)),
           'elapsed_api_time': f'{elapsed_time:.2f}',
           'email': credentials.email
       }
       logger.log_struct(json_obj, "INFO")
       return create_api_response('Success', data=result, message=f"Total elapsed API time {elapsed_time:.2f}")
   except Exception as e:
       job_status = "Failed"
       message = "Unable to get chunk text response"
       logging.exception(message)
       return create_api_response(job_status, message=message, error="Internal server error")
   finally:
       gc.collect()


@app.post("/backend_connection_configuration")
async def backend_connection_configuration():
    try:
        start = time.time()
        uri = get_value_from_env("NEO4J_URI")
        username= get_value_from_env("NEO4J_USERNAME")
        database= get_value_from_env("NEO4J_DATABASE")
        password= get_value_from_env("NEO4J_PASSWORD")
        if all([uri, username, database, password]):
            graph = Neo4jGraph()
            logging.info(f'login connection status of object: {graph}')
            if graph is not None:
                graph_connection = True
                result = await asyncio.to_thread(connection_check_and_get_vector_dimensions, graph, database, None, uri)
                result['uri'] = uri
                result['database'] = database
                end = time.time()
                elapsed_time = end - start
                result['api_name'] = 'backend_connection_configuration'
                result['elapsed_api_time'] = f'{elapsed_time:.2f}'
                result['graph_connection'] = f'{graph_connection}',
                result['connection_from'] = 'backendAPI'
                logger.log_struct(result, "INFO")
                return create_api_response('Success',message="Backend connection successful",data=result)
        else:
            graph_connection = False
            return create_api_response('Success',message="Backend connection is not successful",data=graph_connection)
    except Exception as e:
        graph_connection = False
        job_status = "Failed"
        message="Unable to connect backend DB"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error", data=graph_connection)
    finally:
        gc.collect()
    
@app.get("/list_llm_configs")
async def list_llm_configs():
    """列出所有后端配置的 LLM 模型"""
    configs = []
    for key, value in os.environ.items():
        if key.startswith("LLM_MODEL_CONFIG_") and value:
            model_key = key.replace("LLM_MODEL_CONFIG_", "")
            parts = [p.strip() for p in value.split(",")]
            configs.append({
                "key": model_key,
                "model": parts[0] if len(parts) > 0 else "",
                "base_url": parts[1] if len(parts) > 1 else "",
                "api_key": parts[2] if len(parts) > 2 else "",
                "has_api_key": len(parts) > 2 and bool(parts[2]) and not parts[2].startswith("your_") and "api_key" not in parts[2].lower(),
            })
    return {"success": True, "data": configs}


@app.post("/schema_visualization")
async def get_schema_visualization(credentials: Neo4jCredentials = Depends(get_neo4j_credentials)):
    try:
        start = time.time()
        result = await asyncio.to_thread(visualize_schema,credentials)
        if result:
            logging.info("Graph schema visualization query successful")
        end = time.time()
        elapsed_time = end - start
        logging.info(f'Schema result from DB: {result}')
        json_obj = {'api_name':'schema_visualization','db_url':credentials.uri, 'userName':credentials.userName, 'database':credentials.database, 'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}','email':credentials.email}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success', data=result,message=f"Total elapsed API time {elapsed_time:.2f}")
    except Exception as e:
        message="Unable to get schema visualization from neo4j database"
        logging.exception(message)
        return create_api_response("Failed", message=message, error="Internal server error")
    finally:
        gc.collect()



@app.post("/get_token_limits")
async def get_token_limits(credentials: Neo4jCredentials = Depends(get_neo4j_credentials)):
    """
    Returns the remaining daily and monthly token limits for a user, given email and/or uri.
    Only enabled if TRACK_USER_USAGE env variable is set to 'true'.
    """
    job_status = "Success"
    message = "Token limits fetched successfully"
    try:
        if os.environ.get("TRACK_USER_USAGE", "false").strip().lower() != "true":
            message = "Token tracking is not enabled."
            return create_api_response(job_status, data=None, message=message)
        start = time.time()
        limits = get_remaining_token_limits(credentials.email, credentials.uri)
        end = time.time()
        elapsed_time = end - start
        json_obj = {
            'api_name': 'get_token_limits',
            'db_url': credentials.uri,
            'email': credentials.email,
            'logging_time': formatted_time(datetime.now(timezone.utc)),
            'elapsed_api_time': f'{elapsed_time:.2f}'
        }
        logger.log_struct(json_obj, "INFO")
        return create_api_response(job_status, data=limits, message=message)
    except Exception as e:
        job_status = "Failed"
        message = "Unable to fetch token limits"
        error_details = str(e)
        logger.log_struct({'api_name': 'get_token_limits', 'db_url': credentials.uri, 'email': credentials.email, 'error_details': error_details, 'logging_time': formatted_time(datetime.now(timezone.utc))}, "ERROR")
        logging.exception(f"{message}: {error_details}")
        return create_api_response(job_status, message=message+ error_details[:100], error=error_details)

@app.post('/metric')
async def calculate_metric(
    question: str = Form(),
    context: str = Form(),
    answer: str = Form(),
    model: str = Form(),
    mode: str = Form(),
    embedding_provider: str = Form(None),
    embedding_model: str = Form(None)
):
    """Calculate RAGAS metrics for a given question, context, and answer."""
    try:
        start = time.time()
        context_list = [str(item).strip() for item in json.loads(context)] if context else []
        answer_list = [str(item).strip() for item in json.loads(answer)] if answer else []
        mode_list = [str(item).strip() for item in json.loads(mode)] if mode else []

        result = await asyncio.to_thread(
            get_ragas_metrics, question, context_list, answer_list, model, embedding_provider, embedding_model
        )
        if result is None or "error" in result:
            return create_api_response(
                'Failed',
                message='Failed to calculate evaluation metrics.',
                error=result.get("error", "Ragas evaluation returned null")
            )
        data = {mode: {metric: result[metric][i] for metric in result} for i, mode in enumerate(mode_list)}
        end = time.time()
        elapsed_time = end - start
        json_obj = {'api_name':'metric', 'question':question, 'context':context, 'answer':answer, 'model':model,'mode':mode,
                            'logging_time': formatted_time(datetime.now(timezone.utc)), 'elapsed_api_time':f'{elapsed_time:.2f}'}
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success', data=data)
    except Exception as e:
        logging.exception(f"Error while calculating evaluation metrics: {e}")
        return create_api_response(
            'Failed',
            message="Error while calculating evaluation metrics",
            error="Internal server error"
        )
    finally:
        gc.collect()


@app.post('/additional_metrics')
async def calculate_additional_metrics(question: str = Form(),
                                        context: str = Form(),
                                        answer: str = Form(),
                                        reference: str = Form(),
                                        model: str = Form(),
                                        mode: str = Form(),
                                        embedding_provider: str = Form(None),
                                        embedding_model: str = Form(None)
):
   try:
       context_list = [str(item).strip() for item in json.loads(context)] if context else []
       answer_list = [str(item).strip() for item in json.loads(answer)] if answer else []
       mode_list = [str(item).strip() for item in json.loads(mode)] if mode else []
       result = await get_additional_metrics(question, context_list,answer_list, reference, model, embedding_provider, embedding_model)
       if result is None or "error" in result:
           return create_api_response(
               'Failed',
               message='Failed to calculate evaluation metrics.',
               error=result.get("error", "Ragas evaluation returned null")
           )
       data = {mode: {metric: result[i][metric] for metric in result[i]} for i, mode in enumerate(mode_list)}
       return create_api_response('Success', data=data)
   except Exception as e:
       logging.exception(f"Error while calculating evaluation metrics: {e}")
       return create_api_response(
           'Failed',
           message="Error while calculating evaluation metrics",
           error="Internal server error"
       )
   finally:
       gc.collect()

@app.post("/fetch_embedding_model")
async def fetch_embedding_model(credentials: Neo4jCredentials = Depends(get_neo4j_credentials)):
    """Fetch available embedding models for a given provider."""
    try:
        start = time.time()
        result = await asyncio.to_thread(get_user_embedding_model, credentials.email, credentials.uri)
        end = time.time()
        elapsed_time = end - start
        json_obj = {
            'api_name':'fetch_embedding_model',
            'db_url': credentials.uri,
            'email': credentials.email,
            'logging_time': formatted_time(datetime.now(timezone.utc)),
            'elapsed_api_time':f'{elapsed_time:.2f}'
            }
        logger.log_struct(json_obj, "INFO")
        return create_api_response('Success',data=result)
    except Exception as e:
        job_status = "Failed"
        message="Unable to fetch embedding model"
        logging.exception(message)
        return create_api_response(job_status, message=message, error="Internal server error")
    finally:
        gc.collect() 

@app.get("/change_embedding_model_stream")
async def change_embedding_model_stream(
    request: Request,
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials_from_session),
    embedding_provider: str = "",
    embedding_model: str = ""
):
    """Change the embedding model for a user with SSE progress streaming."""
    async def generate():
        try:
            start_time = time.time()

            yield json.dumps({'type': 'start', 'message': f'正在加载模型: {embedding_model}...'})

            # Run the embedding model change
            result = await asyncio.to_thread(
                change_user_embedding_model,
                credentials.email,
                credentials.uri,
                embedding_provider,
                embedding_model,
                None
            )

            if result.get("status") == "Failed":
                yield json.dumps({'type': 'error', 'message': result.get('message', 'Failed to change embedding model.')})
                return

            message = "Embedding model changed successfully."
            change_index = result.get("change_index")
            if change_index:
                create_vector_fulltext_indexes(credentials, embedding_provider, embedding_model)
                message += " Vector index was dropped and recreated."
                yield json.dumps({'type': 'progress', 'message': '正在重建向量索引...'})

            elapsed_time = time.time() - start_time
            json_obj = {
                'api_name':'change_embedding_model_stream',
                'db_url': credentials.uri,
                'email': credentials.email,
                'embedding_provider': embedding_provider,
                'embedding_model': embedding_model,
                'logging_time': formatted_time(datetime.now(timezone.utc)),
                'elapsed_api_time':f'{elapsed_time:.2f}'
            }
            logger.log_struct(json_obj, "INFO")

            yield json.dumps({'type': 'success', 'message': message, 'data': {'embedding_provider': result.get('new_embedding_provider'), 'embedding_model': result.get('new_embedding_model')}})

        except Exception as e:
            logging.exception("Error in change_embedding_model_stream")
            yield json.dumps({'type': 'error', 'message': str(e)})

    return EventSourceResponse(generate(), ping=60)


@app.post("/change_embedding_model")
async def change_embedding_model(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials),
    embedding_provider=Form(None),
    embedding_model=Form(None)
):
    """Change the embedding model for a user (non-streaming version)."""
    try:
        start_time = time.time()
        result = await asyncio.to_thread(change_user_embedding_model, credentials.email, credentials.uri, embedding_provider, embedding_model)
        if result.get("status") == "Failed":
            return create_api_response(
                status="Failed",
                message=result.get("message", "Failed to change embedding model."),
                error=result.get("message", "Failed to change embedding model.")
            )
        message = "Embedding model changed successfully."
        change_index = result.get("change_index")
        if change_index:
            create_vector_fulltext_indexes(credentials, embedding_provider, embedding_model)
            message += " Vector index was dropped and recreated."

        elapsed_time = time.time() - start_time
        json_obj = {
            'api_name':'change_embedding_model',
            'db_url': credentials.uri,
            'email': credentials.email,
            'embedding_provider': embedding_provider,
            'embedding_model': embedding_model,
            'logging_time': formatted_time(datetime.now(timezone.utc)),
            'elapsed_api_time':f'{elapsed_time:.2f}'
            }
        logger.log_struct(json_obj, "INFO")
        return create_api_response(
            status="Success",
            message=message,
            data={"embedding_provider": result.get("new_embedding_provider"),
                  "embedding_model": result.get("new_embedding_model"),
                  "embedding_dimension": result.get("new_dimension"),
                  "change_index": change_index}
        )
    except Exception as e:
        logging.exception("Exception in change_embedding_model")
        return create_api_response("Failed", message="An unexpected error occurred.", error="Internal server error")
    finally:
        gc.collect()


# ==================== Embedding Model Marketplace API ====================

# Model metadata for the marketplace
EMBEDDING_MODELS_CATALOG = [
    {
        "model": "all-MiniLM-L6-v2",
        "display_name": "all-MiniLM-L6-v2",
        "description": "轻量级英文模型，适合快速原型",
        "dimension": 384,
        "size_mb": 90,
        "hf_name": "sentence-transformers/all-MiniLM-L6-v2",
    },
    {
        "model": "all-MiniLM-L12-v2",
        "display_name": "all-MiniLM-L12-v2",
        "description": "轻量级英文模型，更大上下文",
        "dimension": 384,
        "size_mb": 130,
        "hf_name": "sentence-transformers/all-MiniLM-L12-v2",
    },
    {
        "model": "BAAI/bge-small-zh-v1.5",
        "display_name": "BGE-Small-ZH",
        "description": "中文优化小模型，512维",
        "dimension": 512,
        "size_mb": 100,
        "hf_name": "BAAI/bge-small-zh-v1.5",
    },
    {
        "model": "BAAI/bge-base-zh-v1.5",
        "display_name": "BGE-Base-ZH",
        "description": "中文优化中等模型，768维",
        "dimension": 768,
        "size_mb": 400,
        "hf_name": "BAAI/bge-base-zh-v1.5",
    },
    {
        "model": "Qwen/Qwen3-Embedding-0.6B",
        "display_name": "Qwen3-Embedding-0.6B",
        "description": "通义千问 Embedding，1024维",
        "dimension": 1024,
        "size_mb": 1100,
        "hf_name": "Qwen/Qwen3-Embedding-0.6B",
    },
    {
        "model": "BAAI/bge-m3",
        "display_name": "BGE-M3",
        "description": "多语言模型，1024维",
        "dimension": 1024,
        "size_mb": 2200,
        "hf_name": "BAAI/bge-m3",
    },
    {
        "model": "BAAI/bge-large-zh-v1.5",
        "display_name": "BGE-Large-ZH",
        "description": "中文优化大模型，1024维",
        "dimension": 1024,
        "size_mb": 1300,
        "hf_name": "BAAI/bge-large-zh-v1.5",
    },
]


def _get_local_model_dir(model_name: str) -> str:
    """Get the HuggingFace cache directory for a downloaded model."""
    from src.shared.common_fn import _canonical_sentence_transformer_model_name
    canonical = _canonical_sentence_transformer_model_name(model_name)
    hf_cache = os.path.expanduser("~/.cache/huggingface/hub")
    # HF cache uses models--org--name format
    cache_dir_name = "models--" + canonical.replace("/", "--")
    return os.path.join(hf_cache, cache_dir_name)


def _get_model_size_mb(model_dir: str) -> float:
    """Calculate the size of a model directory in MB."""
    if not os.path.isdir(model_dir):
        return 0.0
    total_size = 0
    for dirpath, dirnames, filenames in os.walk(model_dir):
        for f in filenames:
            fp = os.path.join(dirpath, f)
            if os.path.exists(fp):
                total_size += os.path.getsize(fp)
    return round(total_size / (1024 * 1024), 1)


@app.post("/embedding_model_status")
async def embedding_model_status():
    """Get the download status of all embedding models in the catalog."""
    try:
        models_status = []
        for model_info in EMBEDDING_MODELS_CATALOG:
            model_dir = _get_local_model_dir(model_info["model"])
            is_downloaded = os.path.isdir(model_dir)
            size_mb = _get_model_size_mb(model_dir) if is_downloaded else 0.0
            models_status.append({
                "model": model_info["model"],
                "display_name": model_info["display_name"],
                "description": model_info["description"],
                "dimension": model_info["dimension"],
                "size_mb": model_info["size_mb"],
                "downloaded": is_downloaded,
                "actual_size_mb": size_mb,
            })
        return create_api_response("Success", data=models_status)
    except Exception as e:
        logging.exception("Error in embedding_model_status")
        return create_api_response("Failed", message=str(e), error="Internal server error")


@app.get("/download_embedding_model_stream")
async def download_embedding_model_stream(
    request: Request,
    model: str = "",
):
    """Download an embedding model with SSE progress streaming."""
    async def generate():
        try:
            if not model:
                yield json.dumps({'type': 'error', 'message': '模型名称不能为空'})
                return

            # Find model in catalog
            model_info = next((m for m in EMBEDDING_MODELS_CATALOG if m["model"] == model), None)
            if not model_info:
                yield json.dumps({'type': 'error', 'message': f'未知模型: {model}'})
                return

            model_dir = _get_local_model_dir(model)
            if os.path.isdir(model_dir):
                display_name = model_info["display_name"]
                yield json.dumps({'type': 'start', 'message': '模型已存在，跳过下载'})
                yield json.dumps({'type': 'success', 'message': f'{display_name} 已就绪', 'data': {'model': model, 'already_downloaded': True}})
                return

            display_name = model_info["display_name"]
            yield json.dumps({'type': 'start', 'message': f'开始下载: {display_name}...'})

            # Download model in thread
            from src.shared.common_fn import _ensure_sentence_transformer_model_downloaded

            def download_task():
                _ensure_sentence_transformer_model_downloaded(model, model_dir)
                return True

            # Run download
            await asyncio.to_thread(download_task)

            yield json.dumps({'type': 'progress', 'message': '下载完成'})
            yield json.dumps({'type': 'success', 'message': f'{display_name} 下载完成', 'data': {'model': model}})

        except Exception as e:
            logging.exception("Error in download_embedding_model_stream")
            yield json.dumps({'type': 'error', 'message': str(e)})

    return EventSourceResponse(generate(), ping=60)


@app.post("/download_embedding_model")
async def download_embedding_model(
    model: str = Form(""),
):
    """Download an embedding model (non-streaming version)."""
    try:
        if not model:
            return create_api_response("Failed", message="模型名称不能为空")

        model_info = next((m for m in EMBEDDING_MODELS_CATALOG if m["model"] == model), None)
        if not model_info:
            return create_api_response("Failed", message=f"未知模型: {model}")

        model_dir = _get_local_model_dir(model)
        if os.path.isdir(model_dir):
            return create_api_response("Success", message="模型已下载", data={"model": model})

        from src.shared.common_fn import _ensure_sentence_transformer_model_downloaded
        await asyncio.to_thread(_ensure_sentence_transformer_model_downloaded, model, model_dir)

        return create_api_response("Success", message=f"{model_info['display_name']} 下载完成", data={"model": model})
    except Exception as e:
        logging.exception("Error in download_embedding_model")
        return create_api_response("Failed", message=str(e), error="Internal server error")


# ==================== Tag Management API ====================

@app.get("/tags")
async def get_tags(request: Request):
    """获取所有已使用的标签"""
    try:
        try:
            credentials = await get_neo4j_credentials_from_session(request)
            graph = create_graph_database_connection(credentials)
            graphDb_data_Access = graphDBdataAccess(graph)
            tags = await asyncio.to_thread(graphDb_data_Access.get_all_tags)
            return create_api_response("Success", data={"tags": tags})
        except Exception as cred_error:
            # If credentials not available (not connected yet), return empty list
            logging.warning(f"Tags requested before connection: {cred_error}")
            return create_api_response("Success", data={"tags": []})
    except Exception as e:
        logging.exception("Error getting tags")
        return create_api_response("Failed", message="获取标签失败", error=str(e))
    finally:
        gc.collect()


def create_graph_database_connection_from_env():
    """Create Neo4j graph connection from environment variables"""
    uri = os.getenv("NEO4J_URI", "bolt://localhost:7687")
    username = os.getenv("NEO4J_USERNAME", "neo4j")
    password = os.getenv("NEO4J_PASSWORD", "password")
    database = os.getenv("NEO4J_DATABASE", "neo4j")
    return Neo4jGraph(url=uri, username=username, password=password, database=database)

@app.post("/tags")
async def create_tag(request: Request, tag: str = Form(...)):
    """创建全局标签"""
    try:
        credentials = await get_neo4j_credentials(request)
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        result = await asyncio.to_thread(graphDb_data_Access.create_tag, tag)
        return create_api_response("Success", data={"tag": result}, message="标签创建成功")
    except ValueError as e:
        return create_api_response("Failed", message=str(e))
    except Exception as e:
        logging.exception("Error creating tag")
        return create_api_response("Failed", message="创建标签失败", error=str(e))
    finally:
        gc.collect()


@app.delete("/tags/{tag}")
async def delete_tag(request: Request, tag: str):
    """删除全局标签（从所有文档移除 + 删除标签节点）"""
    try:
        credentials = await get_neo4j_credentials(request)
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        await asyncio.to_thread(graphDb_data_Access.delete_tag, tag)
        return create_api_response("Success", message="标签删除成功")
    except Exception as e:
        logging.exception("Error deleting tag")
        return create_api_response("Failed", message="删除标签失败", error=str(e))
    finally:
        gc.collect()


@app.delete("/tags/{tag}/from_all")
async def remove_tag_from_all(request: Request, tag: str):
    """从所有文档移除标签（保留标签节点）"""
    try:
        credentials = await get_neo4j_credentials(request)
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        await asyncio.to_thread(graphDb_data_Access.remove_tag_from_all_documents, tag)
        return create_api_response("Success", message="已从所有文档移除标签")
    except Exception as e:
        logging.exception("Error removing tag from all")
        return create_api_response("Failed", message="移除标签失败", error=str(e))
    finally:
        gc.collect()


@app.get("/document/{file_name}/tags")
async def get_document_tags(request: Request, file_name: str):
    """获取文档的标签列表"""
    try:
        try:
            credentials = await get_neo4j_credentials_from_session(request)
            graph = create_graph_database_connection(credentials)
            graphDb_data_Access = graphDBdataAccess(graph)
            tags = await asyncio.to_thread(graphDb_data_Access.get_document_tags, file_name)
            return create_api_response("Success", data={"tags": tags})
        except Exception as cred_error:
            # If credentials not available (not connected yet), return empty list
            logging.warning(f"Document tags requested before connection: {cred_error}")
            return create_api_response("Success", data={"tags": []})
    except Exception as e:
        logging.exception("Error getting document tags")
        return create_api_response("Failed", message="获取文档标签失败", error=str(e))
    finally:
        gc.collect()


@app.post("/document/{file_name}/tags")
async def add_tag(request: Request, file_name: str, tag: str = Form(...)):
    """给文档添加标签"""
    try:
        credentials = await get_neo4j_credentials(request)
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        tags = await asyncio.to_thread(graphDb_data_Access.add_tag_to_document, file_name, tag)
        return create_api_response("Success", data={"tags": tags}, message="标签添加成功")
    except ValueError as e:
        return create_api_response("Failed", message=str(e))
    except Exception as e:
        logging.exception("Error adding tag")
        return create_api_response("Failed", message="添加标签失败", error=str(e))
    finally:
        gc.collect()


@app.delete("/document/{file_name}/tags/{tag}")
async def remove_tag(request: Request, file_name: str, tag: str):
    """删除文档的指定标签"""
    try:
        credentials = await get_neo4j_credentials(request)
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        tags = await asyncio.to_thread(graphDb_data_Access.remove_tag_from_document, file_name, tag)
        return create_api_response("Success", data={"tags": tags}, message="标签删除成功")
    except Exception as e:
        logging.exception("Error removing tag")
        return create_api_response("Failed", message="删除标签失败", error=str(e))
    finally:
        gc.collect()


@app.post("/tags/batch")
async def batch_add_tags(
    request: Request,
    file_names: str = Form(...),
    tags: str = Form(...)
):
    """批量给多个文件打标签"""
    try:
        import json
        credentials = await get_neo4j_credentials(request)
        file_names_list = json.loads(file_names) if isinstance(file_names, str) else file_names
        tags_list = json.loads(tags) if isinstance(tags, str) else tags

        if not file_names_list or not isinstance(file_names_list, list):
            return create_api_response("Failed", message="file_names 必须是非空数组")
        if not tags_list or not isinstance(tags_list, list):
            return create_api_response("Failed", message="tags 必须是非空数组")

        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        result = await asyncio.to_thread(graphDb_data_Access.batch_add_tags, file_names_list, tags_list)
        return create_api_response("Success", data=result, message="批量添加标签成功")
    except ValueError as e:
        return create_api_response("Failed", message=str(e))
    except Exception as e:
        logging.exception("Error batch adding tags")
        return create_api_response("Failed", message="批量添加标签失败", error=str(e))
    finally:
        gc.collect()


@app.post("/tags/batch_remove")
async def batch_remove_tags(
    request: Request,
    file_names: str = Form(...),
    tags: str = Form(...)
):
    """批量从多个文件删除标签"""
    try:
        import json
        credentials = await get_neo4j_credentials(request)
        file_names_list = json.loads(file_names) if isinstance(file_names, str) else file_names
        tags_list = json.loads(tags) if isinstance(tags, str) else tags

        if not file_names_list or not isinstance(file_names_list, list):
            return create_api_response("Failed", message="file_names 必须是非空数组")
        if not tags_list or not isinstance(tags_list, list):
            return create_api_response("Failed", message="tags 必须是非空数组")

        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        result = await asyncio.to_thread(graphDb_data_Access.batch_remove_tags, file_names_list, tags_list)
        return create_api_response("Success", data=result, message="批量删除标签成功")
    except Exception as e:
        logging.exception("Error batch removing tags")
        return create_api_response("Failed", message="批量删除标签失败", error=str(e))
    finally:
        gc.collect()


@app.post("/document/rename")
async def rename_document(
    request: Request,
    old_name: str = Form(...),
    new_name: str = Form(...)
):
    """重命名文档"""
    try:
        old_name = old_name.strip()
        new_name = new_name.strip()

        if not old_name or not new_name:
            return create_api_response("Failed", message="文件名不能为空")

        if old_name == new_name:
            return create_api_response("Failed", message="新文件名不能与原文件名相同")

        # 验证文件名安全性
        sanitize_filename(new_name)

        credentials = await get_neo4j_credentials(request)
        graph = create_graph_database_connection(credentials)
        graphDb_data_Access = graphDBdataAccess(graph)
        result = await asyncio.to_thread(graphDb_data_Access.rename_document, old_name, new_name)
        return create_api_response("Success", data={"newFileName": result}, message="重命名成功")
    except ValueError as e:
        return create_api_response("Failed", message=str(e))
    except Exception as e:
        logging.exception("Error renaming document")
        return create_api_response("Failed", message="重命名失败", error=str(e))
    finally:
        gc.collect()


if __name__ == "__main__":
    port = int(os.environ.get("BACKEND_PORT", 8000))
    host = os.environ.get("BACKEND_HOST", "127.0.0.1")
    uvicorn.run(app, host=host, port=port, timeout_keep_alive=150)

