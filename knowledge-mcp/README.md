# knowledge-mcp

Knowledge base MCP server for AI agents. Provides semantic search, graph query, and document retrieval over a Neo4j-powered knowledge base.

Built on [FastMCP](https://gofastmcp.com) and [Neo4j](https://neo4j.com), designed to work with Claude Code, Claude Desktop, and any MCP-compatible AI agent.

## Features

- **Semantic search** — vector similarity search across document chunks
- **Graph search** — hybrid retrieval combining vector search with knowledge graph entities and relationships
- **Fulltext search** — keyword-based search for exact matching
- **Document management** — list documents, read full content by chunks
- **Entity exploration** — find entities, browse relationships, view graph schema
- **Dual embedding support** — local models (sentence-transformers) or remote API (OpenAI-compatible)

## Install

```bash
# Basic (no embedding model — only fulltext/graph tools work)
pip install knowledge-mcp

# With local embedding model
pip install knowledge-mcp[sentence-transformer]

# With OpenAI-compatible API
pip install knowledge-mcp[openai]

# Everything
pip install knowledge-mcp[all]
```

## Quick Start

### 1. Configure

```bash
export NEO4J_URI="neo4j://localhost:7687"
export NEO4J_USERNAME="neo4j"
export NEO4J_PASSWORD="your_password"
export NEO4J_DATABASE="neo4j"

# Embedding — choose one:
# Option A: local model (requires sentence-transformers)
export EMBEDDING_PROVIDER="sentence-transformer"
export EMBEDDING_MODEL="all-MiniLM-L6-v2"

# Option B: remote API (requires openai)
export EMBEDDING_PROVIDER="openai"
export EMBEDDING_MODEL="text-embedding-3-small"
export EMBEDDING_API_BASE="https://api.openai.com/v1"
export EMBEDDING_API_KEY="sk-xxx"
```

Or use a `.env` file — copy `.env.example` and edit.

### 2. Run

```bash
# stdio mode (for Claude Code / Claude Desktop)
knowledge-mcp --transport stdio

# HTTP mode (for remote access)
knowledge-mcp --transport http --host 0.0.0.0 --port 8100

# Or with explicit args
knowledge-mcp --db-url neo4j://localhost:7687 --username neo4j --password xxx --embedding-model all-MiniLM-L6-v2
```

### 3. Connect to Claude Code

Add to your project's `.mcp.json`:

```json
{
  "mcpServers": {
    "knowledge-mcp": {
      "command": "knowledge-mcp",
      "args": ["--transport", "stdio"],
      "env": {
        "NEO4J_URI": "neo4j://localhost:7687",
        "NEO4J_USERNAME": "neo4j",
        "NEO4J_PASSWORD": "your_password",
        "EMBEDDING_PROVIDER": "sentence-transformer",
        "EMBEDDING_MODEL": "all-MiniLM-L6-v2"
      }
    }
  }
}
```

Or connect via HTTP:

```bash
claude mcp add knowledge-mcp --transport http http://your-server:8100/mcp/
```

## Tools

| Tool | Description |
|------|-------------|
| `search_knowledge` | Semantic vector search across document chunks. Primary tool for finding relevant info. |
| `graph_search` | Hybrid search: vector search + entity/relationship context from the knowledge graph. |
| `fulltext_search` | Keyword-based fulltext search for exact matching. |
| `list_documents` | List all documents with status, chunk count, and entity count. |
| `get_document_chunks` | Get full text content of a specific document. |
| `find_entities` | Search entities by name with partial match support. |
| `entity_relationships` | Get all relationships connected to an entity. |
| `get_schema` | Get graph schema: node types, properties, relationship types. |
| `entity_stats` | Node and relationship counts by type. |

## CLI Options

```
knowledge-mcp [OPTIONS]

Options:
  --db-url              Neo4j connection URL (default: neo4j://localhost:7687)
  --username            Neo4j username (default: neo4j)
  --password            Neo4j password
  --database            Neo4j database name (default: neo4j)
  --embedding-model     Embedding model name (default: all-MiniLM-L6-v2)
  --embedding-provider  Embedding provider: sentence-transformer | openai
  --embedding-api-base  API base URL (for openai provider)
  --embedding-api-key   API key (for openai provider)
  --transport           Transport: stdio | sse | http (default: stdio)
  --host                Server host (for http/sse, default: 127.0.0.1)
  --port                Server port (for http/sse, default: 8100)
  --read-only           Disable write tools
```

## Knowledge Base Schema

Designed for use with [LLM Graph Builder](https://github.com/nhoanganhpro/llm-graph-builder) or any system that creates this node structure:

- `Document` — source documents (fileName, fileType, status, total_chunks)
- `Chunk` — text chunks with embeddings (text, embedding)
- `__Entity__` — extracted entities with labels (Parameter, Function, Concept, etc.)
- Relationships: `PART_OF` (Chunk→Document), `HAS_ENTITY` (Chunk→Entity)

Vector indexes expected: `vector` (on Chunk.embedding), `keyword` (fulltext on Chunk.text).

## License

Apache 2.0