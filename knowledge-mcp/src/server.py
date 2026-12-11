import json
import logging
import re
from typing import Optional

from fastmcp.server import FastMCP
from mcp.types import ToolAnnotations
from neo4j import AsyncGraphDatabase, AsyncDriver, Query, RoutingControl
from neo4j.exceptions import Neo4jError
from pydantic import Field

from .embedding import BaseEmbedder

logger = logging.getLogger("knowledge_mcp")


class KnowledgeBase:
    def __init__(self, driver: AsyncDriver, database: str, embedder: BaseEmbedder):
        self._driver = driver
        self._database = database
        self._embedder = embedder

    async def query(self, cypher: str, params: dict = None) -> list[dict]:
        q = Query(cypher, timeout=30.0)
        return await self._driver.execute_query(
            q,
            parameters_=params or {},
            routing_control=RoutingControl.READ,
            database_=self._database,
            result_transformer_=lambda r: r.data(),
        )


def _sanitize(obj, list_limit=64):
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if k in ("embedding", "embedding_model"):
                continue
            sv = _sanitize(v, list_limit)
            if sv is not None:
                out[k] = sv
        return out
    if isinstance(obj, list):
        if len(obj) >= list_limit:
            return None
        return [_sanitize(i, list_limit) for i in obj if _sanitize(i, list_limit) is not None]
    return obj


def _json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, default=str)


def create_server(
    driver: AsyncDriver,
    database: str,
    embedder: BaseEmbedder,
) -> FastMCP:
    mcp = FastMCP("knowledge-mcp", stateless_http=True)
    kb = KnowledgeBase(driver, database, embedder)

    @mcp.tool(
        annotations=ToolAnnotations(title="Search Knowledge", readOnlyHint=True, idempotentHint=True),
    )
    async def search_knowledge(
        query: str = Field(..., description="Search query text"),
        top_k: int = Field(default=5, description="Number of results to return"),
        document_filter: Optional[str] = Field(default=None, description="Filter by document file name"),
    ) -> str:
        """Semantic vector search across all document chunks in the knowledge base.

        Returns matching text chunks with source document info and relevance scores.
        This is the primary tool for finding relevant information to answer questions.
        """
        try:
            query_vector = embedder.embed(query)
        except Exception as e:
            return f"Embedding error: {e}"

        if document_filter:
            cypher = """
            CALL db.index.vector.queryNodes('vector', $top_k, $query_vector)
            YIELD node AS chunk, score
            MATCH (chunk)-[:PART_OF]->(d:Document)
            WHERE d.fileName = $doc_name
            RETURN chunk.text AS text, d.fileName AS source, score
            ORDER BY score DESC
            """
            params = {"top_k": top_k * 3, "query_vector": query_vector, "doc_name": document_filter}
        else:
            cypher = """
            CALL db.index.vector.queryNodes('vector', $top_k, $query_vector)
            YIELD node AS chunk, score
            OPTIONAL MATCH (chunk)-[:PART_OF]->(d:Document)
            RETURN chunk.text AS text,
                   COALESCE(d.fileName, 'unknown') AS source,
                   score
            ORDER BY score DESC
            """
            params = {"top_k": top_k, "query_vector": query_vector}

        try:
            rows = await kb.query(cypher, params)
            results = [{"text": r["text"][:2000], "source": r["source"], "score": round(r["score"], 4)} for r in rows]
            return _json(results)
        except Neo4jError as e:
            return f"Search error: {e}"

    @mcp.tool(
        annotations=ToolAnnotations(title="Fulltext Search", readOnlyHint=True, idempotentHint=True),
    )
    async def fulltext_search(
        query: str = Field(..., description="Search keywords"),
        top_k: int = Field(default=5, description="Number of results"),
    ) -> str:
        """Keyword-based fulltext search across document chunks.

        Use this when you need exact keyword matching rather than semantic similarity.
        """
        cypher = """
        CALL db.index.fulltext.queryNodes('keyword', $query)
        YIELD node AS chunk, score
        OPTIONAL MATCH (chunk)-[:PART_OF]->(d:Document)
        RETURN chunk.text AS text,
               COALESCE(d.fileName, 'unknown') AS source,
               score
        ORDER BY score DESC
        LIMIT $top_k
        """
        try:
            rows = await kb.query(cypher, {"query": query, "top_k": top_k})
            results = [{"text": r["text"][:2000], "source": r["source"], "score": round(r["score"], 4)} for r in rows]
            return _json(results)
        except Neo4jError as e:
            return f"Search error: {e}"

    @mcp.tool(
        annotations=ToolAnnotations(title="Graph Search", readOnlyHint=True, idempotentHint=True),
    )
    async def graph_search(
        query: str = Field(..., description="Search query text"),
        top_k: int = Field(default=5, description="Number of chunk results"),
        document_filter: Optional[str] = Field(default=None, description="Filter by document file name"),
    ) -> str:
        """Hybrid search: combines vector search with knowledge graph entity/relationship context.

        Returns text chunks PLUS connected entities and relationships.
        Best tool for comprehensive knowledge retrieval.
        """
        try:
            query_vector = embedder.embed(query)
        except Exception as e:
            return f"Embedding error: {e}"

        cypher = """
        CALL db.index.vector.queryNodes('vector', $top_k, $query_vector)
        YIELD node AS chunk, score
        MATCH (chunk)-[:PART_OF]->(d:Document)
        WITH d, collect(DISTINCT {chunk: chunk, score: score}) AS chunks, avg(score) AS avg_score

        UNWIND chunks AS cs
        WITH d, avg_score, cs.chunk AS chunk, cs.score AS chunk_score
        OPTIONAL MATCH (chunk)-[:HAS_ENTITY]->(e:__Entity__)
        WITH d, avg_score, chunk, chunk_score, collect(DISTINCT e) AS entities
        WITH d, avg_score,
             collect({text: chunk.text, score: chunk_score}) AS chunk_list,
             collect(DISTINCT entities) AS all_entity_lists

        UNWIND all_entity_lists AS entity_list
        UNWIND entity_list AS e
        WITH DISTINCT e, d, avg_score, chunk_list
        OPTIONAL MATCH (e)-[r]-(neighbor)
        WITH d, avg_score, chunk_list,
             collect(DISTINCT e.id)[0..20] AS entity_names,
             collect(DISTINCT {
                 entity: e.id,
                 rel: type(r),
                 target: COALESCE(neighbor.id, neighbor.fileName, neighbor.text)
             })[0..30] AS relationships

        WITH d, avg_score, chunk_list, entity_names, relationships
        RETURN avg_score AS score,
               d.fileName AS source,
               [c IN chunk_list | {text: c.text, score: c.score}] AS chunks,
               entity_names,
               relationships
        ORDER BY score DESC
        """
        if document_filter:
            cypher = cypher.replace(
                "MATCH (chunk)-[:PART_OF]->(d:Document)",
                "MATCH (chunk)-[:PART_OF]->(d:Document) WHERE d.fileName = $doc_name"
            )

        params = {"top_k": top_k, "query_vector": query_vector}
        if document_filter:
            params["doc_name"] = document_filter

        try:
            rows = await kb.query(cypher, params)
            results = []
            for r in rows:
                entry = {
                    "source": r["source"],
                    "score": round(r["score"], 4),
                    "chunks": [{"text": c["text"][:1500], "score": round(c["score"], 4)} for c in r.get("chunks", [])[:3]],
                    "entities": r.get("entity_names", []),
                    "relationships": [
                        {"from": rel["entity"], "via": rel["rel"], "to": str(rel["target"])[:100]}
                        for rel in r.get("relationships", [])[:10]
                        if rel.get("entity") and rel.get("rel") and rel.get("target")
                    ],
                }
                results.append(entry)
            return _json(results)
        except Neo4jError as e:
            return f"Graph search error: {e}"

    @mcp.tool(
        annotations=ToolAnnotations(title="List Documents", readOnlyHint=True, idempotentHint=True),
    )
    async def list_documents() -> str:
        """List all documents in the knowledge base with their status, chunk count, and entity count."""
        cypher = """
        MATCH (d:Document)
        WHERE d.fileName IS NOT NULL
        RETURN d.fileName AS fileName, d.fileType AS fileType, d.status AS status,
               d.total_chunks AS totalChunks, d.entityNodeCount AS entityCount,
               d.processingTime AS processingTime
        ORDER BY d.fileName
        """
        try:
            rows = await kb.query(cypher)
            return _json([_sanitize(r) for r in rows])
        except Neo4jError as e:
            return f"Error: {e}"

    @mcp.tool(
        annotations=ToolAnnotations(title="Get Document Chunks", readOnlyHint=True, idempotentHint=True),
    )
    async def get_document_chunks(
        file_name: str = Field(..., description="Document file name to retrieve chunks from"),
    ) -> str:
        """Get all text chunks for a specific document. Use this to read the full content of a document."""
        cypher = """
        MATCH (d:Document {fileName: $file_name})<-[:PART_OF]-(c:Chunk)
        RETURN c.text AS text, c.id AS chunk_id
        ORDER BY c.id
        """
        try:
            rows = await kb.query(cypher, {"file_name": file_name})
            if not rows:
                return f"No chunks found for '{file_name}'"
            text = "\n\n---\n\n".join(f"[Chunk {r['chunk_id']}] {r['text']}" for r in rows)
            return text[:50000]
        except Neo4jError as e:
            return f"Error: {e}"

    @mcp.tool(
        annotations=ToolAnnotations(title="Find Entities", readOnlyHint=True, idempotentHint=True),
    )
    async def find_entities(
        name: str = Field(..., description="Entity name or ID to search for (partial match)"),
        label: Optional[str] = Field(default=None, description="Filter by label (e.g. 'Parameter', 'Function')"),
    ) -> str:
        """Search for entities in the knowledge graph by name."""
        if label:
            if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", label):
                return "Error: invalid label name"
            cypher = f"""
            MATCH (n:{label})
            WHERE toLower(n.id) CONTAINS toLower($name)
            RETURN n.id AS id, labels(n) AS labels, n.description AS description
            LIMIT 20
            """
        else:
            cypher = """
            MATCH (n:__Entity__)
            WHERE toLower(n.id) CONTAINS toLower($name)
            RETURN n.id AS id, labels(n) AS labels, n.description AS description
            LIMIT 20
            """
        try:
            rows = await kb.query(cypher, {"name": name})
            results = [
                {"id": r["id"], "labels": [l for l in r.get("labels", []) if l != "__Entity__"], "description": r.get("description")}
                for r in rows
            ]
            return _json(results)
        except Neo4jError as e:
            return f"Error: {e}"

    @mcp.tool(
        annotations=ToolAnnotations(title="Entity Relationships", readOnlyHint=True, idempotentHint=True),
    )
    async def entity_relationships(
        entity_id: str = Field(..., description="Entity ID to explore relationships for"),
    ) -> str:
        """Get all relationships connected to a specific entity."""
        cypher = """
        MATCH (n:__Entity__ {id: $entity_id})
        OPTIONAL MATCH (n)-[r]->(m)
        WITH n, collect({from: n.id, rel: type(r), to: m.id, labels: labels(m)}) AS outgoing
        OPTIONAL MATCH (m2)-[r2]->(n)
        WITH outgoing + collect({from: m2.id, rel: type(r2), to: n.id, labels: labels(n)}) AS all_rels
        UNWIND all_rels AS rel
        WITH rel WHERE rel.rel IS NOT NULL
        RETURN rel.from AS source, rel.rel AS relationship, rel.to AS target,
               [l IN rel.labels WHERE l <> '__Entity__'] AS target_labels
        LIMIT 50
        """
        try:
            rows = await kb.query(cypher, {"entity_id": entity_id})
            results = [
                {"from": r["source"], "via": r["relationship"], "to": r["target"], "to_labels": r.get("target_labels", [])}
                for r in rows
            ]
            return _json(results)
        except Neo4jError as e:
            return f"Error: {e}"

    @mcp.tool(
        annotations=ToolAnnotations(title="Get Schema", readOnlyHint=True, idempotentHint=True),
    )
    async def get_schema(
        sample_size: int = Field(default=1000, description="Sample size for schema inference. -1 for full graph."),
    ) -> str:
        """Get the knowledge graph schema: node types, properties, and relationship types."""
        cypher = f"CALL apoc.meta.schema({{sample: {sample_size}}}) YIELD value RETURN value"
        try:
            rows = await kb.query(cypher)
            if rows:
                schema = rows[0].get("value", rows[0])
                cleaned = {}
                for key, entry in schema.items():
                    out = {"type": entry.get("type")}
                    if "count" in entry:
                        out["count"] = entry["count"]
                    props = entry.get("properties", {})
                    if props:
                        out["properties"] = {p: {"type": info.get("type")} for p, info in props.items()}
                    cleaned[key] = out
                return _json(cleaned)
            return "{}"
        except Neo4jError as e:
            if "ProcedureNotFound" in str(e):
                return "APOC plugin not installed."
            return f"Error: {e}"

    @mcp.tool(
        annotations=ToolAnnotations(title="Entity Stats", readOnlyHint=True, idempotentHint=True),
    )
    async def entity_stats() -> str:
        """Get statistics: node counts by label, relationship counts by type."""
        node_cypher = """
        MATCH (n) UNWIND labels(n) AS label
        RETURN label, count(*) AS count ORDER BY count DESC
        """
        rel_cypher = """
        MATCH ()-[r]->()
        RETURN type(r) AS relationship, count(*) AS count ORDER BY count DESC
        """
        try:
            node_rows = await kb.query(node_cypher)
            rel_rows = await kb.query(rel_cypher)
            result = {
                "nodes": {r["label"]: r["count"] for r in node_rows},
                "relationships": {r["relationship"]: r["count"] for r in rel_rows},
            }
            return _json(result)
        except Neo4jError as e:
            return f"Error: {e}"

    return mcp


async def run_server(
    db_url: str,
    username: str,
    password: str,
    database: str,
    embedding_model: str,
    embedding_provider: str = "sentence-transformer",
    embedding_api_base: str = None,
    embedding_api_key: str = None,
    transport: str = "stdio",
    host: str = "127.0.0.1",
    port: int = 8100,
):
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")

    from .embedding import create_embedder
    embedder = create_embedder(embedding_provider, embedding_model, embedding_api_base, embedding_api_key)
    driver = AsyncGraphDatabase.driver(db_url, auth=(username, password))
    mcp = create_server(driver, database, embedder)

    match transport:
        case "stdio":
            logger.info("Starting Knowledge MCP server (stdio)")
            await mcp.run_stdio_async()
        case "sse":
            logger.info(f"Starting Knowledge MCP server (sse) on {host}:{port}")
            await mcp.run_http_async(host=host, port=port, path="/mcp/", transport="sse")
        case "http":
            logger.info(f"Starting Knowledge MCP server (http) on {host}:{port}")
            await mcp.run_http_async(host=host, port=port, path="/mcp/")