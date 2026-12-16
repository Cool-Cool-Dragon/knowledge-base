import logging
from langchain_core.documents import Document
from langchain_openai import ChatOpenAI
from langchain_groq import ChatGroq
from langchain_neo4j import LLMGraphTransformer
from langchain_experimental.graph_transformers.llm import _Graph
from langchain_neo4j import Neo4jGraph
from src.shared.constants import ADDITIONAL_INSTRUCTIONS
from src.shared.llm_graph_builder_exception import LLMGraphBuilderException
import re
from langchain_core.callbacks.manager import CallbackManager
from src.shared.common_fn import UniversalTokenUsageHandler,get_value_from_env

def _parse_max_tokens(env_value: str, default: int = 8192) -> int:
    """Parse optional max_tokens from env value. Format: '...,max_tokens'. Returns int."""
    parts = env_value.split(",")
    last = parts[-1].strip().lower()
    if last.startswith("max_tokens="):
        try:
            return int(last.split("=", 1)[1])
        except (ValueError, IndexError):
            pass
    return default


def get_llm(model: str):
    """Retrieve the specified language model based on the model name."""
    model = model.upper().replace('.', '_').strip()
    env_key = f"LLM_MODEL_CONFIG_{model}"
    env_value = get_value_from_env(env_key)

    if not env_value:
        err = f"Environment variable '{env_key}' is not defined as per format or missing"
        logging.error(err)
        raise Exception(err)

    logging.info("Model: {}".format(env_key))
    callback_handler = UniversalTokenUsageHandler()
    callback_manager = CallbackManager([callback_handler])
    max_tokens = _parse_max_tokens(env_value)
    try:
        if "QWEN" in model:
            # Alibaba DashScope (通义千问) - OpenAI-compatible API
            parts = [p.strip() for p in env_value.split(",")]
            model_name, api_endpoint, api_key = parts[0], parts[1], parts[2]
            llm = ChatOpenAI(
                api_key=api_key,
                base_url=api_endpoint,
                model=model_name,
                temperature=0,
                max_tokens=max_tokens,
                callbacks=callback_manager,
            )

        elif "DEEPSEEK" in model:
            # DeepSeek - OpenAI-compatible API
            parts = [p.strip() for p in env_value.split(",")]
            model_name, api_endpoint, api_key = parts[0], parts[1], parts[2]
            llm = ChatOpenAI(
                api_key=api_key,
                base_url=api_endpoint,
                model=model_name,
                temperature=0,
                max_tokens=max_tokens,
                callbacks=callback_manager,
            )

        elif "SPARK" in model:
            # iFlyTek Spark (讯飞星火) - OpenAI-compatible API
            parts = [p.strip() for p in env_value.split(",")]
            model_name, api_endpoint, api_key = parts[0], parts[1], parts[2]
            llm = ChatOpenAI(
                api_key=api_key,
                base_url=api_endpoint,
                model=model_name,
                temperature=0,
                max_tokens=max_tokens,
                callbacks=callback_manager,
            )

        else:
            # 通用 OpenAI-兼容 API 兜底
            parts = [p.strip() for p in env_value.split(",")]
            model_name, api_endpoint, api_key = parts[0], parts[1], parts[2]
            llm = ChatOpenAI(
                api_key=api_key,
                base_url=api_endpoint,
                model=model_name,
                temperature=0,
                max_tokens=max_tokens,
                callbacks=callback_manager,
            )
    except Exception as e:
        err = f"Error while creating LLM '{model}': {str(e)}"
        logging.error(err)
        raise Exception(err)
    logging.info(f"Model created - Model Version: {model_name or ''}")
    return llm, model_name or "", callback_handler

def get_llm_model_name(llm):
    """Extract name of llm model from llm object"""
    for attr in ["model_name", "model", "model_id"]:
        model_name = getattr(llm, attr, None)
        if model_name:
            return model_name.lower()
    logging.info("Could not determine model name; defaulting to empty string")
    return ""

def get_combined_chunks(chunkId_chunkDoc_list, chunks_to_combine):
    combined_chunk_document_list = []
    combined_chunks_page_content = [
        "".join(
            document["chunk_doc"].page_content
            for document in chunkId_chunkDoc_list[i : i + chunks_to_combine]
        )
        for i in range(0, len(chunkId_chunkDoc_list), chunks_to_combine)
    ]
    combined_chunks_ids = [
        [
            document["chunk_id"]
            for document in chunkId_chunkDoc_list[i : i + chunks_to_combine]
        ]
        for i in range(0, len(chunkId_chunkDoc_list), chunks_to_combine)
    ]

    for i in range(len(combined_chunks_page_content)):
        combined_chunk_document_list.append(
            Document(
                page_content=combined_chunks_page_content[i],
                metadata={"combined_chunk_ids": combined_chunks_ids[i]},
            )
        )
    return combined_chunk_document_list

def get_chunk_id_as_doc_metadata(chunkId_chunkDoc_list):
    combined_chunk_document_list = [
       Document(
           page_content=document["chunk_doc"].page_content,
           metadata={"chunk_id": [document["chunk_id"]]},
       )
       for document in chunkId_chunkDoc_list
   ]
    return combined_chunk_document_list
      

async def _retry_unstructured(
    llm, combined_chunk_document_list, allowedNodes, allowedRelationship, callback_handler, additional_instructions, retry_count
):
    """Fallback: retry graph extraction using unstructured mode (ignore_tool_usage=True) which has node_type auto-completion."""
    try:
        llm_transformer = LLMGraphTransformer(
            llm=llm,
            node_properties=False,
            relationship_properties=False,
            allowed_nodes=allowedNodes,
            allowed_relationships=allowedRelationship,
            ignore_tool_usage=True,
            additional_instructions=ADDITIONAL_INSTRUCTIONS + (additional_instructions if additional_instructions else "")
        )
        result = await llm_transformer.aconvert_to_graph_documents(combined_chunk_document_list)
        logging.info(f"Unstructured retry succeeded: {len(result)} graph documents")
        token_usage = 0
        try:
            if callback_handler:
                usage = callback_handler.report()
                token_usage = usage.get("total_tokens", 0)
        except Exception:
            pass
        return result, token_usage
    except Exception as retry_err:
        logging.error(f"Unstructured retry also failed: {retry_err}", exc_info=True)
        raise LLMGraphBuilderException(f"Graph transformation failed (both structured and unstructured): {str(retry_err)}")


async def get_graph_document_list(
    llm, combined_chunk_document_list, allowedNodes, allowedRelationship, callback_handler, additional_instructions=None, retry_count=0
):
    if additional_instructions:
        additional_instructions = sanitize_additional_instruction(additional_instructions)

    def _ensure_list(val):
        if val is None or val == '' or val == '[]':
            return None
        if isinstance(val, list):
            return val if val else None
        if isinstance(val, str):
            try:
                import json
                parsed = json.loads(val)
                return parsed if isinstance(parsed, list) and parsed else None
            except (json.JSONDecodeError, ValueError):
                return None
        return None

    allowedNodes = _ensure_list(allowedNodes)
    allowedRelationship = _ensure_list(allowedRelationship)
    logging.info(f"Graph transformation params: allowedNodes={allowedNodes}, allowedRelationship={allowedRelationship}")

    graph_document_list = []
    token_usage = 0
    try:
        try:
            llm.with_structured_output(_Graph)
            supports_structured_output = True
        except Exception:
            supports_structured_output = False
        if supports_structured_output and not isinstance(llm, ChatGroq):
            node_properties = False
            relationship_properties = False
            ignore_tool_usage = False
        else:
            logging.info("LLM does not support structured output; excluding descriptions in graph")
            node_properties = False
            relationship_properties = False
            ignore_tool_usage = True

        llm_transformer = LLMGraphTransformer(
            llm=llm,
            node_properties=node_properties,
            relationship_properties=relationship_properties,
            allowed_nodes=allowedNodes,
            allowed_relationships=allowedRelationship,
            ignore_tool_usage=ignore_tool_usage,
            additional_instructions=ADDITIONAL_INSTRUCTIONS + (additional_instructions if additional_instructions else "")
        )

        graph_document_list = await llm_transformer.aconvert_to_graph_documents(combined_chunk_document_list)
    except Exception as e:
        logging.error(f"Error in graph transformation: {e}", exc_info=True)
        err_str = str(e)

        # DynamicGraph validation failure (e.g. missing source_node_type) → retry with unstructured mode
        if any(k in err_str for k in ["source_node_type", "target_node_type", "target_node_id", "source_node_id"]) or "validation error" in err_str.lower():
            logging.warning("Structured output validation failed, retrying with unstructured mode")
            return await _retry_unstructured(
                llm, combined_chunk_document_list, allowedNodes, allowedRelationship,
                callback_handler, additional_instructions, retry_count
            )

        if ("length limit was reached" in err_str or "Could not parse response content as the length" in err_str):
            if len(combined_chunk_document_list) > 1 and retry_count < 3:
                mid = len(combined_chunk_document_list) // 2
                logging.warning(
                    f"Response truncated (retry {retry_count + 1}), splitting {len(combined_chunk_document_list)} docs into 2"
                )
                left = await get_graph_document_list(
                    llm, combined_chunk_document_list[:mid], allowedNodes, allowedRelationship,
                    callback_handler, additional_instructions, retry_count + 1
                )
                right = await get_graph_document_list(
                    llm, combined_chunk_document_list[mid:], allowedNodes, allowedRelationship,
                    callback_handler, additional_instructions, retry_count + 1
                )
                return left[0] + right[0], left[1] + right[1]
            if retry_count >= 3:
                logging.error("Max retries reached for graph transformation. Skipping this chunk set.")
                return [], 0
        raise LLMGraphBuilderException(f"Graph transformation failed: {str(e)}")
    finally:
        try:
            if callback_handler:
                usage = callback_handler.report()
                token_usage = usage.get("total_tokens", 0)
        except Exception as usage_err:
            logging.error(f"Error while reporting token usage: {usage_err}")

    return graph_document_list, token_usage

async def get_graph_from_llm(model, chunkId_chunkDoc_list, allowedNodes, allowedRelationship, chunks_to_combine, additional_instructions=None):
   try:
       llm, model_name,callback_handler = get_llm(model)
       logging.info(f"Using model: {model_name}")

       if chunks_to_combine is None or chunks_to_combine < 1:
           chunks_to_combine = 1

       combined_chunk_document_list = get_combined_chunks(chunkId_chunkDoc_list, chunks_to_combine)
       logging.info(f"Combined {len(combined_chunk_document_list)} chunks")

       graph_document_list, token_usage = await get_graph_document_list(
           llm,
           combined_chunk_document_list,
           allowedNodes,
           allowedRelationship,
           callback_handler,
           additional_instructions,
       )
       logging.info(f"Generated {len(graph_document_list)} graph documents")
       return graph_document_list, token_usage
   except LLMGraphBuilderException:
       raise
   except Exception as e:
       logging.error(f"Error in get_graph_from_llm: {e}", exc_info=True)
       raise LLMGraphBuilderException(f"Error in getting graph from llm: {e}")

def sanitize_additional_instruction(instruction: str) -> str:
   """
   Sanitizes additional instruction by:
   - Replacing curly braces `{}` with `[]` to prevent variable interpretation.
   - Removing potential injection patterns like `os.getenv()`, `eval()`, `exec()`.
   - Stripping problematic special characters.
   - Normalizing whitespace.
   Args:
       instruction (str): Raw additional instruction input.
   Returns:
       str: Sanitized instruction safe for LLM processing.
   """
   logging.info("Sanitizing additional instructions")
   instruction = instruction.replace("{", "[").replace("}", "]")  # Convert `{}` to `[]` for safety
   # Step 2: Block dangerous function calls
   injection_patterns = [r"os\.getenv\(", r"eval\(", r"exec\(", r"subprocess\.", r"import os", r"import subprocess"]
   for pattern in injection_patterns:
       instruction = re.sub(pattern, "[BLOCKED]", instruction, flags=re.IGNORECASE)
   # Step 4: Normalize spaces
   instruction = re.sub(r'\s+', ' ', instruction).strip()
   return instruction
