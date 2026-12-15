# 知识库系统 - 前端

基于 React 18 + TypeScript + Vite 构建的知识图谱前端应用，支持文档上传、网站爬取、知识图谱可视化和 RAG 问答。

## 功能特性

- **本地文件上传**：支持拖拽或选择上传 PDF、Word、文本等文档
- **网页来源爬取**：输入任意网址，自动爬取子页面并按目录分组导入
- **知识图谱构建**：通过 LLM 提取实体和关系，存入 Neo4j 图数据库
- **图谱可视化**：基于 Neo4j NVL 的交互式图谱浏览
- **RAG 智能问答**：多种检索模式（向量、全文、混合、图谱增强）
- **评估指标**：支持 RAGAS 评估（忠实度、召回率等）
- **主题切换**：支持亮色/暗色模式

## 技术栈

| 类别 | 技术 |
|------|------|
| 框架 | React 18 + TypeScript |
| 构建 | Vite |
| UI | MUI Material + Neo4j Needle Design System + Tailwind CSS v4 |
| 图谱 | Neo4j NVL |
| HTTP | Axios |

## 快速开始

```bash
# 安装依赖
yarn install

# 配置环境变量
cp example.env .env
# 编辑 .env 填入后端 API 地址等配置

# 开发模式
yarn run dev

# 生产构建
yarn run build

# 代码检查
yarn run lint
```

## 环境配置

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `VITE_BACKEND_API_URL` | 后端 API 地址 | - |
| `VITE_SKIP_AUTH` | 跳过登录认证 | `true` |
| `VITE_REACT_APP_SOURCES` | 启用的上传源 | `local,web` |
| `VITE_LLM_MODELS` | 可用 LLM 模型列表 | - |
| `VITE_CHAT_MODES` | 聊天检索模式 | 使用默认 |

## 项目结构

```
src/
├── API/              # Axios 实例和拦截器
├── components/       # React 组件
│   ├── ChatBot/      # 聊天问答界面
│   ├── Layout/       # 布局（侧边栏、头部）
│   ├── WebSources/   # 网页来源输入（含爬取配置）
│   ├── DataSources/  # 本地文件上传
│   └── Graph/        # 图谱可视化
├── context/          # React Context（凭证、文件状态、主题）
├── hooks/            # 自定义 Hooks
├── services/         # API 调用函数
├── utils/            # 工具函数和常量
└── types.ts          # TypeScript 类型定义
```

## 数据源说明

当前支持两种数据源：

1. **本地文件**：拖拽或点击上传，支持 PDF/DOC/TXT/MD 等格式
2. **网页 URL**：输入网址后可选择爬取深度（1-3）和最大页面数，系统自动发现子页面并按目录分组

> 注：YouTube、Wikipedia、S3、GCS 等数据源因国内网络限制已移除。