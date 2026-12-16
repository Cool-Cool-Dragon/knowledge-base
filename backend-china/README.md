# 知识库系统 - 后端

基于 FastAPI 的知识图谱构建后端，支持文档解析、网页爬取、LLM 实体关系抽取、Neo4j 图谱存储和 RAG 问答。

## 功能特性

- **文档解析**：支持 PDF、Word、TXT、HTML 等格式的本地文件上传
- **网页爬取**：输入网址自动爬取子页面，按目录分组导入（支持深度 1-3，最多 200 页）
- **知识图谱构建**：LLM 驱动的实体/关系抽取，支持多种中国 LLM（通义千问、DeepSeek、Spark）
- **向量检索**：Qwen Embedding + Neo4j 向量索引，支持混合检索（向量 + 全文 + 图谱）
- **RAG 问答**：多轮对话、上下文感知、检索增强生成
- **评估指标**：RAGAS 评估框架集成
- **SSRF 防护**：所有外部 URL 请求经过公网 IP 验证

## 前置条件

- Python 3.12+
- Neo4j 5.x 数据库
- LLM API 密钥（通义千问/DeepSeek/Spark 等）
- Tesseract OCR（可选，用于识别图片型 PDF）：`brew install tesseract tesseract-lang`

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
uvicorn score:app --reload

# 生产部署
gunicorn score:app --workers 8 --threads 8 \
  --worker-class uvicorn.workers.UvicornWorker \
  --bind 0.0.0.0:8000 --timeout 300
```

## 核心配置

| 环境变量 | 说明 | 默认值 |
|----------|------|--------|
| `NEO4J_URI` | Neo4j 连接地址 | - |
| `NEO4J_USERNAME` | Neo4j 用户名 | - |
| `NEO4J_PASSWORD` | Neo4j 密码 | - |
| `LLM_MODEL_CONFIG_*` | LLM 模型配置 | - |
| `EMBEDDING_MODEL` | Embedding 模型 | `all-MiniLM-L6-v2` |
| `EMBEDDING_PROVIDER` | Embedding 提供方 | local |
| `EFFECTIVE_SEARCH_RATIO` | 检索扩大比例 | 3 |

## API 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/health` | GET | 健康检查 |
| `/connect` | POST | 连接 Neo4j |
| `/upload` | POST | 上传本地文件 |
| `/url/scan` | POST | 扫描网页 URL（支持爬取模式） |
| `/extract` | POST | 提取知识图谱 |
| `/generate` | POST | RAG 问答 |
| `/document_status/{name}` | GET | 查询处理状态 |
| `/sources` | GET | 获取已导入源列表 |
| `/delete` | POST | 删除源文件 |

详细 API 文档：启动后访问 http://127.0.0.1:8000/docs

## 项目结构

```
backend-china/
├── score.py                  # FastAPI 入口
├── src/
│   ├── main.py              # 核心业务逻辑（上传、扫描、提取）
│   ├── QA_integration.py    # RAG 问答管线
│   ├── llm.py               # LLM 工厂（多模型支持）
│   ├── create_chunks.py     # 文档分块
│   ├── make_relationships.py # 向量索引和关系构建
│   ├── graphDB_dataAccess.py # Neo4j 数据访问层
│   ├── communities.py       # 社区检测
│   ├── ragas_eval.py        # RAGAS 评估
│   ├── document_sources/    # 文档源处理
│   │   ├── local_file.py    # 本地文件解析
│   │   └── web_pages.py     # 网页抓取 + 爬取
│   ├── entities/            # 数据模型
│   └── shared/              # 工具函数、常量、SSRF 防护
├── requirements.txt
└── example.env
```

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
docker build -t knowledge-base-backend .
docker run -d -p 8000:8000 --env-file .env knowledge-base-backend
```

## 联系方式

coolcooldragon@hotmail.com