# knowledge-base

基于大语言模型（LLM）和知识图谱的端到端知识库构建系统。支持文档上传、智能分块、实体关系抽取、图谱存储与检索增强生成（RAG）问答，提供从非结构化数据到结构化知识的全链路处理。

## 技术栈

| 层次 | 技术 |
|------|------|
| **后端** | FastAPI + Python 3.12 + Neo4j |
| **前端** | React 18 + TypeScript + Tailwind CSS v4 |
| **知识图谱** | Neo4j (实体关系抽取 + GDS 图算法) |
| **嵌入模型** | sentence-transformer / 通义千问 / 腾讯语义嵌入 |
| **LLM** | 通义千问 / DeepSeek / 讯飞星火 / OpenAI 兼容 API |

## 项目结构

```
knowledge-base/
├── backend-china/          # 后端服务
│   ├── score.py            # FastAPI 入口
│   ├── src/                # 核心模块
│   │   ├── main.py         # API 路由（文件上传、图谱抽取、状态轮询）
│   │   ├── llm.py          # LLM 工厂（支持多种国内大模型）
│   │   ├── graphDB_dataAccess.py  # Neo4j 数据访问层
│   │   ├── graph_query.py  # 图谱查询操作
│   │   ├── QA_integration.py     # RAG 问答管线
│   │   ├── communities.py  # 社区检测与层次构建
│   │   ├── ragas_eval.py   # RAGAS 评估指标
│   │   └── document_sources/   # 文档源（本地文件、S3、GCS、网页、Wikipedia、YouTube）
│   ├── requirements.txt    # Python 依赖
│   └── Dockerfile
│
├── frontend-china/         # 前端应用
│   ├── src/
│   │   ├── components/     # React 组件
│   │   ├── context/        # React Context（状态管理）
│   │   ├── services/       # API 调用服务
│   │   └── utils/          # 工具函数与常量
│   ├── package.json
│   └── Dockerfile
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
uvicorn score:app --reload
```

服务启动后访问：
- Swagger UI: http://127.0.0.1:8000/docs
- ReDoc: http://127.0.0.1:8000/redocs

### 2. 前端

```bash
cd frontend-china

# 安装依赖
yarn i

# 配置环境变量
cp .env.example .env.local
# 编辑 .env.local，填入后端 API 地址

# 启动开发服务器
yarn run dev
```

## 核心功能

### 文档管理
- 支持多种文档源：本地文件、S3、GCS、网页、Wikipedia、YouTube
- 支持 PDF、TXT、HTML、Markdown、Word、Excel、PPT、图片等格式
- 分块上传与大文件处理
- 文档状态实时追踪（SSE 推送）

### 知识图谱构建
- 基于 LLM 的实体关系抽取
- 支持自定义图谱模式（节点标签 + 关系类型约束）
- 实体嵌入向量生成
- GDS 社区检测与层次构建
- 图谱可视化预览

### RAG 问答
- 多种检索模式：向量、图谱、图谱+向量、全文、实体搜索
- 多轮对话支持
- 对话摘要与历史管理
- RAGAS 质量评估（相关性、忠实度、实体召回、语义得分、ROUGE 得分）

### 用户管理
- Token 用量追踪（日/月限制）
- Auth0 认证（可选）
- CORS 跨域配置

## 配置说明

主要配置项在 `.env` 文件中：

| 配置项 | 说明 |
|--------|------|
| `NEO4J_URI` / `NEO4J_USERNAME` / `NEO4J_PASSWORD` | Neo4j 数据库连接 |
| `LLM_MODEL_CONFIG_XXX` | 大模型 API 配置（格式：model_name,base_url,api_key） |
| `EMBEDDING_PROVIDER` | 嵌入模型提供者（sentence-transformer / qwen / tencent） |
| `EMBEDDING_MODEL` | 嵌入模型名称 |
| `TRACK_USER_USAGE` | 是否开启 token 用量追踪 |

详细配置请参考 `backend-china/example.env`。

## 部署

### Docker

```bash
# 后端
docker build -t llm-graph-builder-backend -f backend-china/Dockerfile .
docker run -p 8000:8000 llm-graph-builder-backend

# 前端
docker build -t llm-graph-builder-frontend -f frontend-china/Dockerfile .
docker run -p 80:80 llm-graph-builder-frontend
```

## 开发指南

- 后端代码规范参考 `backend-china/.eslintrc.json`
- 前端自动格式化：`yarn run format`
- 前端代码检查：`yarn run lint`
- 性能测试：`python Performance_test.py`（Locust）
