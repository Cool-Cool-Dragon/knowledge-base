# 酷库（酷酷龙知识库）

基于大语言模型（LLM）和知识图谱的端到端知识库构建系统。支持文档上传、智能分块、LLM 驱动的实体关系抽取、Neo4j 图谱存储与多模式 RAG 问答，提供从非结构化数据到结构化知识的全链路处理能力。

## 核心功能

### 文档管理
- 本地文件上传（拖拽或选择），支持 PDF、Word、TXT、HTML、Markdown、Excel、PPT 等格式
- 网页 URL 爬取，支持爬取深度 1-3、最大 200 页，按目录自动分组
- 分块上传与大文件处理（可配置分块大小和重叠）
- 文档标签管理、重命名
- SSE 实时状态推送 + 轮询降级

### 知识图谱构建
- LLM 驱动的实体/关系抽取，支持自定义图谱模式（Schema）
- 多种 Schema 定义方式：从文本提取、从数据库加载、预定义模板、JSON 导入
- 实体嵌入向量生成与 Neo4j 向量索引
- 图谱增强工具：孤立节点清理、重复实体合并、Schema 整合
- GDS 社区检测与层次构建
- Neo4j NVL 交互式图谱可视化（含 Schema 视图）

### RAG 智能问答
- 7 种检索模式：向量、图谱（Cypher）、图谱+向量、全文、图谱+向量+全文、实体搜索+向量、全局搜索+向量+全文
- 多轮对话，历史自动摘要（超 10 轮）
- 上下文感知：支持附加文件上下文、粘贴长文本
- 命令面板（`/` 触发模板）
- 后续建议自动生成
- RAGAS 评估指标（忠实度、答案相关性、上下文精度/召回率）

### 灵活的模型配置
- 前端设置面板（弹窗式），支持用户自定义 LLM 和 Embedding 配置
- 支持 6 种 LLM 提供商预设：通义千问、DeepSeek、OpenAI、讯飞星火、Ollama（本地）、自定义
- 支持 5 种 Embedding 提供商：sentence-transformer、通义千问、OpenAI、腾讯混元、自定义
- 配置导入/导出（JSON 格式，含 API Key）
- 后端环境变量配置自动检测与导入

### 用户管理
- Auth0 认证（可选，默认关闭）
- Token 用量追踪（日/月限制）
- 数据库连接管理（支持多库切换、断开重连）

## 技术栈

| 层次 | 技术 |
|------|------|
| **前端** | React 18 + TypeScript + Vite + Tailwind CSS v4 |
| **UI 组件** | Neo4j NDL + MUI Material |
| **图谱可视化** | Neo4j NVL |
| **后端** | FastAPI + Python 3.12 + LangChain |
| **图数据库** | Neo4j 5.x（含 GDS 图算法插件） |
| **LLM** | OpenAI 兼容 API（通义千问 / DeepSeek / 讯飞星火 / OpenAI / Ollama） |
| **Embedding** | sentence-transformer / 通义千问 / OpenAI / 腾讯混元 |

## 项目结构

```
knowledge-base/
├── backend-china/              # 后端服务（FastAPI）
│   ├── score.py                # FastAPI 入口 + 全部路由
│   ├── src/
│   │   ├── main.py             # 核心业务逻辑（上传、提取、状态管理）
│   │   ├── llm.py              # LLM 工厂（多模型 + 前端配置解析）
│   │   ├── QA_integration.py   # RAG 问答管线（7 种检索模式）
│   │   ├── make_relationships.py # 向量索引 + 关系构建
│   │   ├── post_processing.py  # 后处理任务（KNN、社区、去重）
│   │   ├── communities.py      # 社区检测与层次构建
│   │   ├── graphDB_dataAccess.py # Neo4j 数据访问层
│   │   ├── ragas_eval.py       # RAGAS 评估指标
│   │   └── document_sources/   # 文档源处理（本地文件、网页）
│   ├── requirements.txt
│   └── example.env
│
├── frontend-china/             # 前端应用（React）
│   ├── src/
│   │   ├── App.tsx             # 路由（/, /readonly, /chat-only）
│   │   ├── components/
│   │   │   ├── Layout/         # 布局（Header、侧边栏、Drawer）
│   │   │   ├── ChatBot/        # 聊天问答（Drawer + 全屏模式）
│   │   │   ├── Settings/       # 设置弹窗（LLM/Embedding 配置）
│   │   │   ├── Graph/          # 图谱可视化（NVL 集成）
│   │   │   ├── DataSources/    # 数据源（本地上传、网页）
│   │   │   ├── Popups/         # 弹窗（连接、图谱增强、删除等）
│   │   │   └── UI/             # 通用组件
│   │   ├── context/            # 状态管理（凭证、文件、LLM 配置）
│   │   ├── services/           # API 调用（30+ 服务端点）
│   │   └── utils/              # 工具函数与常量
│   ├── package.json
│   └── vite.config.ts
│
└── README.md
```

## 快速开始

### 1. 后端

```bash
cd backend-china

# 创建虚拟环境
python3.12 -m venv venv
source venv/bin/activate

# 安装依赖
pip install -r requirements.txt

# 配置环境变量
cp example.env .env
# 编辑 .env，填入 Neo4j 连接信息和大模型 API 密钥

# 启动服务
uvicorn score:app --reload --port 3333
```

### 2. 前端

```bash
cd frontend-china

# 安装依赖
yarn install

# 配置环境变量
cp example.env .env
# 编辑 .env，设置 VITE_BACKEND_API_URL 指向后端地址

# 启动开发服务器
yarn run dev
```

### 3. 生产构建

```bash
# 后端
gunicorn score:app --workers 8 --threads 8 \
  --worker-class uvicorn.workers.UvicornWorker \
  --bind 0.0.0.0:8000 --timeout 300

# 前端
yarn run build
# 产物在 dist/ 目录
```

## 配置说明

### 后端核心配置（`.env`）

| 配置项 | 说明 | 示例 |
|--------|------|------|
| `NEO4J_URI` | Neo4j 连接地址 | `neo4j://localhost:7687` |
| `NEO4J_USERNAME` | Neo4j 用户名 | `neo4j` |
| `NEO4J_PASSWORD` | Neo4j 密码 | - |
| `NEO4J_DATABASE` | 数据库名 | `neo4j` |
| `LLM_MODEL_CONFIG_*` | LLM 模型配置 | `model_name,base_url,api_key` |
| `EMBEDDING_PROVIDER` | Embedding 提供方 | `sentence-transformer` / `qwen` |
| `EMBEDDING_MODEL` | Embedding 模型 | `all-MiniLM-L6-v2` |
| `AUTHENTICATION_REQUIRED` | 启用 Auth0 认证 | `false` |
| `TRACK_USER_USAGE` | Token 用量追踪 | `false` |

### 前端核心配置（`.env`）

| 配置项 | 说明 | 默认值 |
|--------|------|--------|
| `VITE_BACKEND_API_URL` | 后端 API 地址 | - |
| `VITE_SKIP_AUTH` | 跳过 Auth0 登录 | `true` |
| `VITE_REACT_APP_SOURCES` | 启用的数据源 | `local,web` |
| `VITE_LLM_MODELS` | 可用 LLM 模型 | `QWEN3_6` |
| `VITE_BATCH_SIZE` | 批量处理数 | `2` |
| `VITE_CHAT_MODES` | 聊天检索模式 | 使用默认 7 种 |

## API 端点概览

后端提供 40+ 个 REST API 端点，按功能分组：

| 分组 | 主要端点 | 说明 |
|------|----------|------|
| **连接** | `/connect`, `/backend_connection_configuration` | Neo4j 连接管理 |
| **文档** | `/upload`, `/url/scan`, `/sources_list`, `/extract` | 文件上传、URL 扫描、文档列表、图谱提取 |
| **状态** | `/document_status/{name}`, `/update_extract_status/{name}`, `/cancelled_job` | 文档处理状态（轮询 + SSE） |
| **问答** | `/chat_bot`, `/chat_cancel`, `/chat_history`, `/clear_chat_bot` | RAG 问答（7 种模式） |
| **图谱** | `/graph_query`, `/schema`, `/schema_visualization`, `/get_neighbours` | 图谱数据查询与可视化 |
| **增强** | `/post_processing`, `/populate_graph_schema`, `/get_duplicate_nodes`, `/merge_duplicate_nodes`, `/delete_unconnected_nodes` | 图谱增强（去重、Schema、社区） |
| **索引** | `/drop_create_vector_index`, `/check_vector_index`, `/change_embedding_model` | 向量索引管理 |
| **标签** | `/tags`, `/document/{name}/tags`, `/tags/batch` | 标签管理 |
| **评估** | `/metric`, `/additional_metrics` | RAGAS 评估指标 |
| **配置** | `/list_llm_configs`, `/get_token_limits` | 模型配置、Token 限制 |

完整 API 文档：启动后端后访问 `http://localhost:3333/docs`

## 部署

### Docker

```bash
# 后端
docker build -t coolkb-backend -f backend-china/Dockerfile .
docker run -d -p 8000:8000 --env-file backend-china/.env coolkb-backend

# 前端
docker build -t coolkb-frontend -f frontend-china/Dockerfile .
docker run -d -p 80:80 coolkb-frontend
```

## 联系方式

coolcooldragon@hotmail.com