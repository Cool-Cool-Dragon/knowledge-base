# 项目概述
基于大语言模型和知识图谱的端到端知识库构建系统。支持文档上传、智能分块、实体关系抽取、图谱存储与检索增强生成（RAG）问答，提供 从非结构化数据到结构化知识的全链路处理。

## 前置条件

- Python 3.12 或更高版本
- pip（Python 包管理器）

## 功能特性

- **API 接口**：本项目提供多种 API 接口来执行特定任务。
- **数据验证**：利用 FastAPI 的数据验证和序列化功能。
- **交互式文档**：通过 Swagger UI 和 ReDoc 访问交互式 API 文档。

## 快速开始

按照以下步骤在本地设置并运行项目：

1. 克隆仓库：

> git clone https://github.com/neo4j-labs/llm-graph-builder.git

> cd llm-graph-builder

2. 创建虚拟环境（推荐）：

> python3.12 -m venv venv
> source venv/bin/activate  # Windows 系统：venv\Scripts\activate

3. 安装依赖：

> pip install -r requirements.txt

## 使用 Uvicorn 运行后端项目

启动服务器：

> uvicorn score:app --reload

## 使用 Docker 运行项目

## 前置条件

开始前请确保以下软件已安装在您的机器上

Docker: https://www.docker.com/

1. 构建 Docker 镜像
   > docker build -t your_image_name .
   
   将 `your_image_name` 替换为有意义的镜像名称

2. 运行 Docker 容器
   > docker run -it -p 8000:8000 your_image_name
   
   将 `8000` 替换为所需的端口号。

## 访问 API 文档

打开浏览器并访问：
- http://127.0.0.1:8000/docs 使用 Swagger UI
- http://127.0.0.1:8000/redocs 使用 ReDoc。

## 项目结构

`score.py`：FastAPI 应用的入口文件

## 配置

更新 `.env` 文件中的环境变量。参考 backend 文件夹中的 example.env 获取更多配置说明。

`OPENAI_API_KEY`：使用 OpenAI 嵌入时的 OpenAI 密钥

`NEO4J_URI`：Neo4j 数据库连接地址

`NEO4J_USERNAME`：Neo4j 数据库用户名

`NEO4J_PASSWORD`：Neo4j 数据库密码

## 联系方式

如有问题或需要支持，请联系：coolcooldragon@hotmail.com
