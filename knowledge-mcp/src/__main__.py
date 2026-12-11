import argparse
import asyncio
import logging
import os

from dotenv import load_dotenv

from .server import run_server

load_dotenv()

logger = logging.getLogger("knowledge_mcp")


def main():
    parser = argparse.ArgumentParser(description="Knowledge Base MCP Server")
    parser.add_argument("--db-url", default=os.getenv("NEO4J_URI", "neo4j://localhost:7687"))
    parser.add_argument("--username", default=os.getenv("NEO4J_USERNAME", "neo4j"))
    parser.add_argument("--password", default=os.getenv("NEO4J_PASSWORD", ""))
    parser.add_argument("--database", default=os.getenv("NEO4J_DATABASE", "neo4j"))
    parser.add_argument("--embedding-model", default=os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2"))
    parser.add_argument("--embedding-provider", default=os.getenv("EMBEDDING_PROVIDER", "sentence-transformer"),
                        choices=["sentence-transformer", "openai"])
    parser.add_argument("--embedding-api-base", default=os.getenv("EMBEDDING_API_BASE"))
    parser.add_argument("--embedding-api-key", default=os.getenv("EMBEDDING_API_KEY"))
    parser.add_argument("--transport", default=os.getenv("MCP_TRANSPORT", "stdio"),
                        choices=["stdio", "sse", "http"])
    parser.add_argument("--host", default=os.getenv("MCP_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("MCP_PORT", "8100")))
    parser.add_argument("--read-only", action="store_true", help="Disable write tools")

    args = parser.parse_args()
    asyncio.run(run_server(
        db_url=args.db_url,
        username=args.username,
        password=args.password,
        database=args.database,
        embedding_model=args.embedding_model,
        embedding_provider=args.embedding_provider,
        embedding_api_base=args.embedding_api_base,
        embedding_api_key=args.embedding_api_key,
        transport=args.transport,
        host=args.host,
        port=args.port,
        read_only=args.read_only,
    ))


if __name__ == "__main__":
    main()