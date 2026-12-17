# 酷库 - 前端

基于 React 18 + TypeScript + Vite 构建的知识图谱前端应用，提供文档上传、知识图谱构建、图谱可视化和多模式 RAG 问答功能。

## 功能特性

### 文档管理
- **本地文件上传**：拖拽或选择上传 PDF、Word、TXT、HTML、Markdown、Excel、PPT 等文档
- **网页 URL 爬取**：输入网址，自动爬取子页面并按目录分组导入（深度 1-3，最多 200 页）
- **分块上传**：大文件自动分块上传，支持进度显示
- **文档标签**：创建、分配、批量管理文档标签
- **文档重命名**：支持重命名已上传文档

### 知识图谱
- **LLM 实体抽取**：基于大模型自动提取文档中的实体和关系
- **Schema 定义**：支持从文本提取、数据库加载、预定义模板、JSON 导入四种方式定义图谱模式
- **图谱增强**：孤立节点清理、重复实体合并、Schema 整合、社区检测
- **图谱可视化**：基于 Neo4j NVL 的交互式图谱浏览，支持 Schema 视图、节点属性查看、搜索过滤

### RAG 智能问答
- **7 种检索模式**：向量、图谱（Cypher）、图谱+向量、全文、图谱+向量+全文、实体搜索+向量、全局搜索+向量+全文
- **多轮对话**：上下文感知，历史自动摘要
- **附加上下文**：支持上传文件或粘贴文本作为临时上下文
- **命令面板**：`/` 键触发聊天模板
- **后续建议**：AI 自动生成追问建议
- **RAGAS 评估**：忠实度、答案相关性、上下文精度等指标

### 模型配置（设置弹窗）
- **LLM 配置管理**：添加/编辑/删除/选择大模型配置
- **6 种提供商预设**：通义千问、DeepSeek、OpenAI、讯飞星火、Ollama（本地）、自定义
- **Embedding 配置**：切换嵌入模型（sentence-transformer、通义千问、OpenAI、腾讯混元、自定义）
- **配置导入/导出**：JSON 格式导出全部配置（含 API Key）
- **后端配置检测**：自动检测后端环境变量中已配置的模型，支持一键导入
- **模型选择联动**：设置中选中的模型自动同步到主界面模型下拉框

### 其他
- **数据库连接管理**：支持连接/断开 Neo4j，多库切换
- **主题切换**：亮色/暗色模式
- **全屏聊天**：`/chat-only` 路由提供独立聊天窗口
- **Token 用量追踪**：日/月限额显示（需后端启用）

## 技术栈

| 类别 | 技术 |
|------|------|
| 框架 | React 18 + TypeScript |
| 构建 | Vite |
| UI | Neo4j NDL + MUI Material + Tailwind CSS v4 |
| 图谱 | Neo4j NVL |
| 表格 | TanStack Table |
| HTTP | Axios |
| 路由 | React Router v6 |
| 认证 | Auth0（可选） |

## 快速开始

```bash
# 安装依赖
yarn install

# 配置环境变量
cp example.env .env
# 编辑 .env，设置 VITE_BACKEND_API_URL 指向后端地址

# 开发模式
yarn run dev

# 生产构建
yarn run build

# 代码检查
yarn run lint

# 格式化
yarn run format
```

## 环境配置

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `VITE_BACKEND_API_URL` | 后端 API 地址 | - |
| `VITE_SKIP_AUTH` | 跳过 Auth0 登录 | `true` |
| `VITE_REACT_APP_SOURCES` | 启用的数据源 | `local,web` |
| `VITE_LLM_MODELS` | 可用 LLM 模型列表 | `QWEN3_6` |
| `VITE_CHAT_MODES` | 聊天检索模式 | 使用默认 7 种 |
| `VITE_BATCH_SIZE` | 批量处理文件数 | `2` |
| `VITE_CHUNK_SIZE` | 分块大小（字节） | `5242880` |
| `VITE_CHUNK_OVERLAP` | 分块重叠比例 | `20` |
| `VITE_LARGE_FILE_SIZE` | 大文件阈值（字节） | `5242880` |

## 项目结构

```
src/
├── App.tsx                          # 路由定义（/, /readonly, /chat-only）
├── Home.tsx                         # 根组件（ErrorBoundary + ThemeWrapper）
├── main.tsx                         # 入口（BrowserRouter）
│
├── API/Index.ts                     # Axios 实例 + 请求拦截器
│                                    # 自动注入 Bearer Token + Neo4j 凭证 + LLM 配置
│
├── context/
│   ├── UserCredentials.tsx          # Neo4j 连接状态
│   ├── UsersFiles.tsx               # 文件列表、模型、分块配置、Schema 选择
│   ├── UserMessages.tsx             # 聊天消息状态
│   ├── LLMConfigContext.tsx         # 用户 LLM/Embedding 配置管理
│   ├── ThemeWrapper.tsx             # 暗色/亮色主题
│   └── Alert.tsx                    # 告警状态
│
├── components/
│   ├── Content.tsx                  # 主内容区（文件表、模型选择、图谱生成）
│   ├── FileTable.tsx                # 文件数据表（分页、排序、过滤、标签）
│   ├── QuickStarter.tsx             # 数据源选择入口
│   │
│   ├── Layout/
│   │   ├── Header.tsx               # 顶栏（设置、主题、聊天、断开连接）
│   │   ├── PageLayout.tsx           # 三栏布局（侧边栏 + 内容 + 聊天 Drawer）
│   │   ├── SideNav.tsx              # 侧边导航
│   │   ├── DrawerChatbot.tsx        # 聊天 Drawer 容器
│   │   └── DrawerDropzone.tsx       # 上传 Drawer 容器
│   │
│   ├── ChatBot/
│   │   ├── Chatbot.tsx              # 聊天主组件（多模式并行、打字效果）
│   │   ├── ChatInput.tsx            # 输入框
│   │   ├── ChatModesSwitch.tsx      # 检索模式切换
│   │   ├── ChatOnlyComponent.tsx    # 全屏聊天（/chat-only）
│   │   ├── ActiveContextBar.tsx     # 上下文栏（文件 + 模式）
│   │   ├── InlineSources.tsx        # 消息来源展示
│   │   ├── ChatInfoModal.tsx        # 聊天详情弹窗（来源、实体、Cypher、指标）
│   │   ├── CommandPalette.tsx       # 命令面板（/ 触发模板）
│   │   ├── FollowUpSuggestions.tsx  # 后续建议
│   │   ├── EditableMessageBubble.tsx # 可编辑消息气泡
│   │   ├── MetricsTab.tsx           # RAGAS 评估指标
│   │   └── PasteTextModal.tsx       # 粘贴长文本
│   │
│   ├── Settings/
│   │   ├── SettingsPage.tsx         # 设置弹窗（NDL Dialog）
│   │   ├── LLMConfigList.tsx        # LLM 配置列表（选择/编辑/删除）
│   │   ├── LLMConfigWizard.tsx      # 添加模型向导（2 步：选提供商 → 填配置）
│   │   ├── EmbeddingConfigPanel.tsx # Embedding 配置面板
│   │   └── ConfigTransfer.tsx       # 配置导入/导出
│   │
│   ├── Graph/
│   │   ├── GraphViewModal.tsx       # 图谱可视化弹窗（NVL InteractiveNvlWrapper）
│   │   ├── SchemaViz.tsx            # Schema 可视化
│   │   ├── GraphPropertiesPanel.tsx # 节点/关系属性面板
│   │   ├── CheckboxSelection.tsx    # 图谱类型过滤（Chunk、Entities、Communities）
│   │   └── ResultOverview.tsx       # 结果概览面板
│   │
│   ├── DataSources/
│   │   ├── Local/DropZone.tsx       # 文件拖拽上传
│   │   └── Web/WebButton.tsx        # 网页 URL 输入
│   │
│   ├── Popups/
│   │   ├── ConnectionModal/         # Neo4j 连接弹窗
│   │   ├── GraphEnhancementDialog/  # 图谱增强（5 个标签页）
│   │   ├── DeletePopUp/             # 删除确认
│   │   ├── ChunkPopUp/              # 文档分块查看
│   │   └── RetryConfirmation/       # 重试确认
│   │
│   └── UI/                          # 通用组件（ErrorBoundary、Legend 等）
│
├── services/                        # API 调用函数（每个文件对应一组后端端点）
│   ├── ConnectAPI.ts                # Neo4j 连接
│   ├── GetFiles.ts                  # 文件列表
│   ├── QnaAPI.ts                    # RAG 问答
│   ├── GraphQuery.ts               # 图谱查询
│   ├── ListLLMConfigs.ts            # 后端 LLM 配置列表
│   └── ...                          # 共 30+ 个服务文件
│
├── hooks/
│   ├── useSse.tsx                   # SSE 实时状态更新
│   ├── useFollowUpSuggestions.ts    # 后续建议生成
│   └── useSpeech.tsx                # 语音朗读
│
├── utils/
│   ├── Constants.ts                 # 全局常量（聊天模式、LLM 列表、图谱查询）
│   ├── configStorage.ts             # localStorage 配置持久化
│   ├── llmProviderPresets.ts        # LLM 提供商预设（6 种）
│   ├── EmbeddingConfigUtils.ts      # Embedding 配置工具
│   ├── FileAPI.ts                   # 文件上传工具
│   └── Queue.ts                     # FIFO 处理队列
│
└── types/
    ├── types.ts                     # 全局类型定义
    └── llmConfig.ts                 # LLM/Embedding 配置类型
```

## 数据流

1. **连接**：用户输入 Neo4j 凭证 → `UserCredentials` 上下文 → Axios 拦截器自动注入每个请求
2. **上传**：拖拽文件 → 分块上传 → 后端处理
3. **处理**：后端 LLM 提取实体 → SSE 推送状态 → 文件表实时更新
4. **图谱**：选择文件 → 生成图谱 → Neo4j 存储 → NVL 可视化
5. **问答**：输入问题 → 选择检索模式 → 后端 RAG 检索 → 流式响应 → 展示来源

## 路由

| 路径 | 说明 |
|------|------|
| `/` | 主应用（需认证，除非 `VITE_SKIP_AUTH=true`） |
| `/readonly` | 只读模式（跳过认证） |
| `/chat-only` | 全屏聊天窗口 |