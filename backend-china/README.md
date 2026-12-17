# 酷库 - 后端

基于 FastAPI 的知识图谱构建后端，支持文档解析、网页爬取、LLM 实体关系抽取、Neo4j 图谱存储和多模式 RAG 问答。

## 功能特性

- **文档解析**：支持 PDF、Word、TXT、HTML、Markdown、Excel、PPT 等格式的本地文件上传
- **网页爬取**：输入 URL 自动爬取子页面，按目录分组导入（深度 1-3，最多 200 页）
- **知识图谱构建**：LLM 驱动的实体/关系抽取，通过 `langchain_neo4j.LLMGraphTransformer` 实现
- **向量检索**：支持 sentence-transformer（本地）、通义千问、OpenAI、腾讯混元 Embedding
- **RAG 问答**：7 种检索模式，多轮对话，历史自动摘要
- **图谱增强**：孤立节点清理、重复实体合并、Schema 整合、KNN 相似度、社区检测
- **RAGAS 评估**：忠实度、答案相关性、上下文精度/召回率等指标
- **SSRF 防护**：所有外部 URL 请求经过公网 IP 验证
- **灵活 LLM 配置**：支持前端动态传入 `llm_config`，也支持后端环境变量配置

## 前置条件

- Python 3.12+
- Neo4j 5.x 数据库（建议启用 GDS 插件以支持社区检测）
- LLM API 密钥（通义千问 / DeepSeek / 讯飞星火等 OpenAI 兼容 API）
- Tesseract OCR（可选，用于图片型 PDF 识别）：`brew install tesseract tesseract-lang`

## 快速开始

```bash
# 创建虚拟环境
python3.12 -m venv venv
source venv/bin/activate

# 安装依赖
pip install -r requirements.txt

# 配置环境变量
cp example.env .env
# 编辑 .env 填入 Neo4j 连接信息和 LLM API 密钥

# 启动开发服务器
uvicorn score:app --reload --port 3333

# 生产部署
gunicorn score:app --workers 8 --threads 8 \
  --worker-class uvicorn.workers.UvicornWorker \
  --bind 0.0.0.0:8000 --timeout 300
```

启动后访问 API 文档：`http://localhost:3333/docs`

## API 端点

### 连接管理

| 端点 | 方法 | 说明 |
|------|------|------|
| `/health` | GET | 健康检查 |
| `/connect` | POST | 连接 Neo4j，检查向量索引维度 |
| `/backend_connection_configuration` | POST | 测试后端自身 Neo4j 连接（使用 .env 凭证） |
| `/verify_auth` | GET | Auth0 Bearer Token 验证 |

### 文档管理

| 端点 | 方法 | 说明 |
|------|------|------|
| `/upload` | POST | 分块上传大文件（自动合并） |
| `/url/scan` | POST | 扫描/创建网页源文档（支持爬取模式） |
| `/sources_list` | POST | 获取文档列表（分页、排序、搜索、过滤） |
| `/document_status/{name}` | GET | 查询单个文档处理状态 |
| `/update_extract_status/{name}` | GET | SSE 实时推送文档处理进度 |
| `/cancelled_job` | POST | 取消正在处理的任务 |
| `/retry_processing` | POST | 重试失败文档（3 种策略） |
| `/document/rename` | POST | 重命名文档 |

### 知识图谱提取

| 端点 | 方法 | 说明 |
|------|------|------|
| `/extract` | POST | 从文档提取知识图谱（分块 → 嵌入 → LLM 实体抽取 → 写入 Neo4j） |
| `/populate_graph_schema` | POST | 从文本提取图谱 Schema |
| `/schema` | POST | 获取当前 Schema（标签 + 关系类型） |
| `/schema_visualization` | POST | 获取 Schema 可视化数据 |

### RAG 问答

| 端点 | 方法 | 说明 |
|------|------|------|
| `/chat_bot` | POST | RAG 问答（支持 7 种检索模式） |
| `/chat_cancel` | POST | 取消正在进行的问答 |
| `/chat_history` | POST | 获取聊天历史 |
| `/clear_chat_bot` | POST | 清除聊天历史 |
| `/chunk_entities` | POST | 获取分块/实体详情（问答引用展示） |

### 图谱查询与可视化

| 端点 | 方法 | 说明 |
|------|------|------|
| `/graph_query` | POST | 查询图谱节点和关系 |
| `/get_neighbours` | POST | 获取邻居节点 |
| `/fetch_chunktext` | POST | 获取文档分块文本（分页） |

### 图谱增强

| 端点 | 方法 | 说明 |
|------|------|------|
| `/post_processing` | POST | 执行后处理任务（KNN 相似度、全文索引、实体嵌入、Schema 整合、社区检测） |
| `/get_unconnected_nodes_list` | POST | 获取孤立节点列表 |
| `/delete_unconnected_nodes` | POST | 删除孤立节点 |
| `/get_duplicate_nodes` | POST | 获取重复节点列表 |
| `/merge_duplicate_nodes` | POST | 合并重复节点 |
| `/delete_document_and_entities` | POST | 删除文档及其实体 |

### 向量索引

| 端点 | 方法 | 说明 |
|------|------|------|
| `/drop_create_vector_index` | POST | 删除并重建向量索引 |
| `/check_vector_index` | POST | 检查向量索引状态 |
| `/fetch_embedding_model` | POST | 获取当前 Embedding 模型配置 |
| `/change_embedding_model` | POST | 切换 Embedding 模型（自动重建索引） |

### 标签管理

| 端点 | 方法 | 说明 |
|------|------|------|
| `/tags` | GET | 获取所有标签 |
| `/tags` | POST | 创建标签 |
| `/tags/{tag}` | DELETE | 删除标签 |
| `/tags/{tag}/from_all` | DELETE | 从所有文档移除标签 |
| `/document/{name}/tags` | GET | 获取文档标签 |
| `/document/{name}/tags` | POST | 为文档添加标签 |
| `/document/{name}/tags/{tag}` | DELETE | 移除文档标签 |
| `/tags/batch` | POST | 批量添加标签 |
| `/tags/batch_remove` | POST | 批量移除标签 |

### 评估与配置

| 端点 | 方法 | 说明 |
|------|------|------|
| `/metric` | POST | RAGAS 评估指标计算 |
| `/additional_metrics` | POST | 额外 RAGAS 指标（含参考答案） |
| `/list_llm_configs` | GET | 列出后端已配置的 LLM 模型 |
| `/get_token_limits` | POST | 获取 Token 用量限额 |

## 核心配置

### Neo4j 连接

| 环境变量 | 说明 | 默认值 |
|----------|------|--------|
| `NEO4J_URI` | Neo4j 连接地址 | - |
| `NEO4J_USERNAME` | Neo4j 用户名 | - |
| `NEO4J_PASSWORD` | Neo4j 密码 | - |
| `NEO4J_DATABASE` | 数据库名 | `neo4j` |

### LLM 配置

| 环境变量 | 说明 | 格式 |
|----------|------|------|
| `LLM_MODEL_CONFIG_{KEY}` | LLM 模型配置 | `model_name,base_url,api_key[,max_tokens=N]` |

支持多个配置，Key 不限。例如：
```
LLM_MODEL_CONFIG_QWEN_MAX="qwen-max,https://dashscope.aliyuncs.com/compatible-mode/v1,sk-xxx"
LLM_MODEL_CONFIG_DEEPSEEK="deepseek-chat,https://api.deepseek.com/v1,sk-xxx"
```

前端可通过 `llm_config` 参数动态传入配置，优先级高于后端环境变量。

### Embedding 配置

| 环境变量 | 说明 | 默认值 |
|----------|------|--------|
| `EMBEDDING_PROVIDER` | Embedding 提供方 | `sentence-transformer` |
| `EMBEDDING_MODEL` | 模型名称 | `all-MiniLM-L6-v2` |
| `IS_EMBEDDING` | 启用文本嵌入 | `True` |
| `ENTITY_EMBEDDING` | 启用实体向量 | `False` |
| `QWEN_EMBEDDING_MODEL_KEY` | 通义千问密钥 | `base_url,api_key` |
| `TENCENT_EMBEDDING_MODEL_KEY` | 腾讯密钥 | `base_url,api_key` |
| `OPENAI_API_KEY` | OpenAI 密钥 | - |

支持的 Embedding 模型：

| 提供方 | 模型 | 维度 |
|--------|------|------|
| sentence-transformer | all-MiniLM-L6-v2, bge-large-zh-v1.5, bge-base-zh-v1.5, bge-m3, Qwen3-Embedding-0.6B | 384-1024 |
| qwen | text-embedding-v3, text-embedding-v4 | 1024-3072 |
| openai | text-embedding-3-large, text-embedding-3-small | 1536-3072 |
| tencent | huanxing-emb-2024-07-31 | 2048 |

### RAG 检索模式

| 模式 | 说明 |
|------|------|
| `vector` | 向量语义搜索（Chunk 文本） |
| `graph` | LLM 生成 Cypher 查询图谱 |
| `graph_vector` | 向量 + 图谱关联扩展 |
| `graph_vector_fulltext` | 向量 + 图谱 + 全文融合（默认） |
| `fulltext` | 全文关键词搜索 |
| `entity_vector` | 实体节点向量搜索 |
| `global_vector` | 社区级全局搜索（GraphRAG） |

### 其他配置

| 环境变量 | 说明 | 默认值 |
|----------|------|--------|
| `AUTHENTICATION_REQUIRED` | 启用 Auth0 认证 | `false` |
| `AUTH0_DOMAIN` / `AUTH0_AUDIENCE` | Auth0 配置 | - |
| `TRACK_USER_USAGE` | Token 用量追踪 | `false` |
| `DAILY_TOKENS_LIMIT` | 日 Token 限额 | `250000` |
| `MONTHLY_TOKENS_LIMIT` | 月 Token 限额 | `1000000` |
| `EFFECTIVE_SEARCH_RATIO` | HNSW 搜索宽度 | `5` |
| `UPDATE_GRAPH_CHUNKS_PROCESSED` | 每批处理分块数 | `20` |
| `KNN_MIN_SCORE` | KNN 最低相似度 | `0.8` |
| `DUPLICATE_SCORE_VALUE` | 重复检测阈值 | `0.97` |
| `ALLOWED_FRONTEND_ORIGINS` | CORS 允许来源 | `*` |

## 项目结构

```
backend-china/
├── score.py                          # FastAPI 入口 + 全部路由定义（47 个端点）
├── src/
│   ├── main.py                       # 核心业务逻辑（上传、提取、状态管理、批量处理）
│   ├── llm.py                        # LLM 工厂（ChatOpenAI，支持前端传入配置）
│   ├── QA_integration.py             # RAG 问答管线（7 种检索模式 + 历史管理）
│   ├── create_chunks.py              # 文档分块（TokenTextSplitter）
│   ├── make_relationships.py         # 向量索引创建 + 分块关系构建
│   ├── post_processing.py            # 后处理任务（KNN、实体嵌入、Schema 整合、社区）
│   ├── communities.py                # 社区检测与层次构建（Leiden 算法）
│   ├── graphDB_dataAccess.py         # Neo4j 数据访问层
│   ├── graph_query.py                # 图谱查询操作
│   ├── neighbours.py                 # 邻居节点查询
│   ├── ragas_eval.py                 # RAGAS 评估指标计算
│   ├── auth_middleware.py            # Auth0 Bearer Token 中间件
│   ├── logger.py                     # 日志配置
│   ├── api_response.py               # API 响应格式
│   │
│   ├── document_sources/             # 文档源处理
│   │   ├── local_file.py             # 本地文件解析（PDF/Word/TXT/HTML/Excel 等）
│   │   └── web_pages.py              # 网页抓取 + 爬取（BeautifulSoup + SSRF 防护）
│   │
│   ├── entities/                     # 数据模型
│   │   ├── source_extract_params.py  # 提取参数定义
│   │   ├── source_node.py            # 源节点模型
│   │   └── user_credential.py        # 用户凭证模型
│   │
│   ├── shared/                       # 共享工具
│   │   ├── common_fn.py              # 通用函数（Embedding 工厂、连接管理）
│   │   └── constants.py              # 常量（检索模式配置、Cypher 查询模板）
│   │
│   └── cronjob/                      # 定时任务
│       ├── reset_daily_tokens/       # 每日 Token 计数重置
│       └── reset_monthly_tokens/     # 每月 Token 计数重置
│
├── requirements.txt                  # Python 依赖
├── example.env                       # 环境变量模板
└── Dockerfile                        # Docker 构建文件
```

## 处理流程

1. **上传阶段**：文件通过 `/upload` 分块上传或 `/url/scan` 创建网页源，生成 Document 节点
2. **提取阶段**：`/extract` 触发处理 → 文档分块 → 每批：嵌入 + LLM 实体抽取 + 写入 Neo4j → 更新计数
3. **后处理阶段**：`/post_processing` 执行可选任务：KNN 相似度图、全文索引、实体嵌入、Schema 整合、社区检测
4. **查询阶段**：`/chat_bot` 根据模式选择检索策略 → Neo4jVector 检索 → LLM 生成回答
5. **管理阶段**：标签、重命名、去重、孤立节点清理、重试/取消

## 网页爬取功能

`/url/scan` 端点支持爬取模式参数：

| 参数 | 类型 | 说明 |
|------|------|------|
| `source_url` | string | 起始 URL |
| `source_type` | string | `web-url` |
| `crawl_depth` | int | 爬取深度（1-3），0 或不传为单页模式 |
| `max_pages` | int | 最大爬取页数（20-200），默认 50 |

爬取结果按 URL 一级目录分组，每组创建一个独立的 Document 源节点。

## Docker 部署

```bash
docker build -t coolkb-backend .
docker run -d -p 8000:8000 --env-file .env coolkb-backend
```

## 联系方式

coolcooldragon@hotmail.com