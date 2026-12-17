# LLM 和 Embedding 配置系统设计

**日期:** 2024-12-17
**状态:** 待实现

## 1. 背景与目标

### 1.1 背景

当前系统使用环境变量 (`LLM_MODEL_CONFIG_*`) 配置大模型，Embedding 模型通过 `EMBEDDING_MODEL` 和 `EMBEDDING_PROVIDER` 配置。这种方式的局限：

- 用户无法在前端自定义模型配置
- 切换模型需要重启后端服务
- 无法支持多用户各自配置不同的 API Key
- 部署到 Tauri 桌面版时，环境变量方案不可行

### 1.2 目标

设计灵活的配置系统，支持：

1. **多 LLM 配置** — 用户可添加、编辑、删除多个大模型配置
2. **Embedding 切换** — 支持多种 Embedding 模型，切换时检查兼容性
3. **实时切换** — 在界面中随时切换当前使用的模型
4. **配置持久化** — 存储在浏览器 localStorage，支持导入导出
5. **向后兼容** — 保留环境变量配置作为 fallback

### 1.3 使用场景

- **在线演示版** — 用户试用功能，配置存浏览器
- **Tauri 桌面版** — 用户本地运行，配置存本地

## 2. 设计决策

| 决策点 | 选择 | 理由 |
|--------|------|------|
| 配置存储 | 纯前端 localStorage | 后端无状态，易于扩展 |
| 模型添加方式 | 向导模式 | 降低配置门槛，预填推荐配置 |
| 模型切换时机 | 实时切换 | 界面下拉选择器，灵活性最高 |
| Embedding 切换 | 警告并拒绝 | 防止误操作导致数据不可用 |
| 配置导入导出 | 需要 | JSON 格式，方便多设备同步 |
| API Key 加密 | 不加密 | Tauri 有系统级隔离，在线版可随时撤销 Key |
| Tauri 后端部署 | 混合模式 | 支持远程后端 + sidecar 本地启动 |

## 3. 数据结构设计

### 3.1 LLM 配置类型

```typescript
// 厂商预置配置
interface LLMProviderPreset {
  id: string;           // 'qwen' | 'deepseek' | 'openai' | 'spark' | 'ollama' | 'custom'
  name: string;         // '通义千问' | 'DeepSeek' | ...
  baseUrl: string;      // 默认 Base URL
  recommendedModels: string[];  // 推荐模型列表
  icon?: string;        // 厂商图标（可选）
}

// 用户 LLM 配置
interface UserLLMConfig {
  id: string;           // UUID，前端生成
  name: string;         // 用户自定义显示名，如 "我的通义"
  provider: string;     // 厂商标识
  model: string;        // 实际模型名，如 "qwen-max"
  baseUrl: string;      // API 端点
  apiKey: string;       // API 密钥
  maxTokens?: number;   // 可选，默认 8192
  createdAt: number;    // 创建时间戳
}
```

### 3.2 Embedding 配置类型

```typescript
interface UserEmbeddingConfig {
  id: string;
  provider: 'sentence-transformer' | 'qwen' | 'tencent' | 'openai' | 'custom';
  model: string;
  dimension: number;
  apiKey?: string;      // 云端 embedding 需要
  baseUrl?: string;     // 自定义端点
}
```

### 3.3 应用配置存储结构

```typescript
interface AppConfig {
  version: string;              // 配置版本，用于迁移
  llmConfigs: UserLLMConfig[];  // 用户配置的所有 LLM
  selectedLLMId: string | null; // 当前选中的 LLM
  embeddingConfig: UserEmbeddingConfig | null;
  neo4jCredentials: {           // 现有逻辑，保持不变
    uri: string;
    userName: string;
    password: string;
    database: string;
  };
}
```

## 4. 后端改造

### 4.1 LLM 配置数据结构

```python
# src/llm.py
from dataclasses import dataclass

@dataclass
class LLMConfig:
    """LLM configuration passed from frontend"""
    model: str           # 实际模型名，如 "qwen-max"
    base_url: str        # API 端点
    api_key: str         # API 密钥
    max_tokens: int = 8192
```

### 4.2 get_llm() 改造

```python
def get_llm(model: str = None, llm_config: LLMConfig = None):
    """
    获取 LLM 实例

    优先级：
    1. llm_config 参数（前端传入）
    2. 环境变量 LLM_MODEL_CONFIG_{model}（向后兼容）
    """
    if llm_config:
        config = llm_config
    elif model:
        env_key = f"LLM_MODEL_CONFIG_{model.upper()}"
        env_value = get_value_from_env(env_key)
        if not env_value:
            raise Exception(f"Environment variable '{env_key}' is not defined")
        parts = [p.strip() for p in env_value.split(",")]
        config = LLMConfig(
            model=parts[0],
            base_url=parts[1],
            api_key=parts[2],
            max_tokens=int(parts[3]) if len(parts) > 3 else 8192
        )
    else:
        raise Exception("Either llm_config or model must be provided")

    callback_handler = UniversalTokenUsageHandler()
    callback_manager = CallbackManager([callback_handler])

    llm = ChatOpenAI(
        api_key=config.api_key,
        base_url=config.base_url,
        model=config.model,
        temperature=0,
        max_tokens=config.max_tokens,
        callbacks=callback_manager,
    )

    return llm, config.model, callback_handler
```

### 4.3 配置解析辅助函数

```python
def parse_llm_config(form_data: FormData) -> LLMConfig:
    """从 FormData 解析 LLM 配置"""
    llm_config_json = form_data.get("llm_config")
    if not llm_config_json:
        return None

    config = json.loads(llm_config_json)
    return LLMConfig(
        model=config.get("model"),
        base_url=config.get("base_url"),
        api_key=config.get("api_key"),
        max_tokens=config.get("max_tokens", 8192)
    )
```

### 4.4 接口改造示例

```python
@app.post("/chat_bot")
async def chat_bot(
    question: str = Form(...),
    session_id: str = Form(...),
    model: str = Form(...),
    llm_config: str = Form(None),  # 新增
    # ... 其他参数
):
    config = parse_llm_config(request)
    llm, model_name, callback = get_llm(llm_config=config)
    # ... 后续逻辑
```

### 4.5 Embedding 改造

```python
# src/shared/common_fn.py
from dataclasses import dataclass

@dataclass
class EmbeddingConfig:
    provider: str
    model: str
    api_key: str = None
    base_url: str = None

def get_embedding_model(config: EmbeddingConfig = None):
    """
    获取 Embedding 模型实例

    优先级：
    1. config 参数（前端传入）
    2. 环境变量 EMBEDDING_MODEL / EMBEDDING_PROVIDER
    """
    if config:
        provider = config.provider
        model_name = config.model
    else:
        provider = get_value_from_env("EMBEDDING_PROVIDER") or "sentence-transformer"
        model_name = get_value_from_env("EMBEDDING_MODEL") or "all-MiniLM-L6-v2"

    if provider == "sentence-transformer":
        return _get_sentence_transformer_embedding(model_name)
    elif provider == "qwen":
        return _get_qwen_embedding(model_name, config.api_key)
    # ... 其他 provider
```

### 4.6 新增向量索引检查接口

```python
@app.post("/check_vector_index")
async def check_vector_index():
    """检查当前数据库是否有向量索引"""
    result = graph.query("""
        CALL db.indexes() YIELD name, labelsOrTypes, properties
        WHERE 'VECTOR' IN labelsOrTypes OR 'vector' IN labelsOrTypes
        RETURN name, labelsOrTypes, properties
    """)

    if not result:
        return {"has_vector_index": False, "dimension": None}

    # 获取向量维度（从索引配置或实际数据）
    current_dimension = get_vector_dimension(result[0]["name"])

    return {
        "has_vector_index": True,
        "dimension": current_dimension,
        "index_name": result[0]["name"]
    }
```

## 5. 前端架构

### 5.1 新增文件结构

```
src/
├── context/
│   └── LLMConfigContext.tsx      # LLM 配置状态管理
├── components/
│   └── Settings/
│       ├── SettingsPage.tsx       # 设置页面入口
│       ├── LLMConfigList.tsx      # LLM 配置列表
│       ├── LLMConfigWizard.tsx    # 添加模型向导
│       ├── EmbeddingConfig.tsx    # Embedding 配置
│       └── ConfigImportExport.tsx # 导入导出
├── types/
│   └── llmConfig.ts               # 类型定义
└── utils/
    └── configStorage.ts           # localStorage 操作
```

### 5.2 LLMConfigContext 接口

```typescript
interface LLMConfigContextType {
  // 配置列表
  configs: UserLLMConfig[];
  selectedConfig: UserLLMConfig | null;

  // CRUD 操作
  addConfig: (config: Omit<UserLLMConfig, 'id' | 'createdAt'>) => void;
  updateConfig: (id: string, config: Partial<UserLLMConfig>) => void;
  deleteConfig: (id: string) => void;
  selectConfig: (id: string) => void;

  // 导入导出
  exportConfigs: () => string;
  importConfigs: (json: string) => void;

  // Embedding
  embeddingConfig: UserEmbeddingConfig | null;
  setEmbeddingConfig: (config: UserEmbeddingConfig) => void;
}
```

### 5.3 模型选择器改造

```typescript
// 改造前
const models = llms.map(m => ({ value: m, label: m }));

// 改造后
const { configs, selectedConfig, selectConfig } = useLLMConfig();
const models = configs.map(c => ({
  value: c.id,
  label: `${c.name} (${c.model})`
}));
```

### 5.4 API 拦截器改造

```typescript
// API/Index.ts
api.interceptors.request.use((config) => {
  const llmConfig = getSelectedLLMConfig();

  if (config.data instanceof FormData) {
    if (llmConfig) {
      config.data.append('llm_config', JSON.stringify(llmConfig));
    }
  }

  return config;
});
```

### 5.5 路由与入口

```typescript
// App.tsx
<Route path="/settings" element={<SettingsPage />} />

// Header.tsx 新增设置按钮
<IconButton onClick={() => navigate('/settings')}>
  <SettingsIcon />
</IconButton>
```

## 6. 向导流程设计

### 6.1 添加模型向导（3 步）

**Step 1: 选择厂商**

用户选择模型厂商，界面显示预置厂商列表。

**Step 2: 填写配置**

根据选择的厂商预填 Base URL 和推荐模型，用户填写：
- 配置名称（自定义）
- API Base URL（已预填）
- 模型名称（下拉选择或手动输入）
- API Key
- 高级选项（Max Tokens，可选）

**Step 3: 完成**

- 保存到 localStorage
- 自动选中新添加的模型
- 显示成功提示

### 6.2 厂商预置数据

```typescript
export const LLM_PROVIDER_PRESETS: LLMProviderPreset[] = [
  {
    id: 'qwen',
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    recommendedModels: ['qwen-max', 'qwen-plus', 'qwen-turbo', 'qwen-long'],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    recommendedModels: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    recommendedModels: ['gpt-4o', 'gpt-4o-mini', 'gpt-3.5-turbo'],
  },
  {
    id: 'spark',
    name: '讯飞星火',
    baseUrl: 'https://spark-api-open.xf-yun.com/v1',
    recommendedModels: ['generalv3.5', 'generalv3', 'general'],
  },
  {
    id: 'ollama',
    name: 'Ollama（本地）',
    baseUrl: 'http://localhost:11434/v1',
    recommendedModels: ['llama3', 'qwen2', 'mistral'],
  },
  {
    id: 'custom',
    name: '自定义',
    baseUrl: '',
    recommendedModels: [],
  },
];
```

## 7. Embedding 配置

### 7.1 切换检查流程

1. 用户选择新 Embedding 模型
2. 前端调用 `/check_vector_index` 检查现有向量索引
3. 如果存在且维度不匹配：
   - 显示警告："切换 Embedding 模型会导致已有向量数据不兼容，需要重新处理所有文档"
   - 显示影响范围："当前有 X 个文档，Y 个 chunk"
   - 用户确认后拒绝切换
4. 如果没有向量索引或维度匹配，允许切换

### 7.2 配置界面

```
┌─────────────────────────────────────┐
│  Embedding 模型配置                  │
├─────────────────────────────────────┤
│  当前配置：                          │
│  本地模型 all-MiniLM-L6-v2 (384维)  │
│                                     │
│  选择新模型：                        │
│  ○ 本地模型 all-MiniLM-L6-v2 (384)  │
│  ● 通义文本嵌入 text-embedding-v3    │
│  ○ 腾讯语义嵌入 huanxing-emb        │
│  ○ 自定义 API                       │
│                                     │
│  API Key: [sk-________________]    │
│  (仅云端模型需要)                    │
│                                     │
│           [保存配置]                 │
└─────────────────────────────────────┘
```

## 8. 导入导出功能

### 8.1 导出格式

```json
{
  "version": "1.0",
  "exportedAt": "2024-12-17T10:30:00Z",
  "llmConfigs": [
    {
      "name": "我的通义",
      "provider": "qwen",
      "model": "qwen-max",
      "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
      "apiKey": "sk-xxx",
      "maxTokens": 8192
    }
  ],
  "embeddingConfig": {
    "provider": "sentence-transformer",
    "model": "all-MiniLM-L6-v2",
    "dimension": 384
  }
}
```

### 8.2 导入选项

- 选择文件
- 是否导入 API Key（安全提示）
- 是否导入 Embedding 配置

## 9. 实现计划

### Phase 1: 后端改造

1. 新增 `LLMConfig` 和 `EmbeddingConfig` 数据类
2. 改造 `get_llm()` 支持 `llm_config` 参数
3. 改造 `get_embedding_model()` 支持 `config` 参数
4. 新增 `/check_vector_index` 接口
5. 修改所有需要 LLM 的接口接受 `llm_config` FormData 字段

### Phase 2: 前端配置管理

1. 新增类型定义文件 `types/llmConfig.ts`
2. 新增 `utils/configStorage.ts` — localStorage 操作
3. 新增 `context/LLMConfigContext.tsx` — 状态管理
4. 新增设置页面组件（SettingsPage、LLMConfigWizard 等）
5. 改造模型选择器 — 从用户配置动态加载
6. 改造 API 拦截器 — 注入 LLM 配置

### Phase 3: Embedding 配置

1. 新增 Embedding 配置组件
2. 实现向量索引检查逻辑
3. 实现切换警告和拒绝机制

### Phase 4: 导入导出

1. 实现导出功能（JSON 序列化）
2. 实现导入功能（JSON 解析 + 验证）
3. 新增导入选项界面

### Phase 5: 测试与优化

1. 多模型切换测试
2. Embedding 切换测试
3. 导入导出测试
4. 向后兼容测试（环境变量配置）

## 10. 向后兼容

- 环境变量 `LLM_MODEL_CONFIG_*` 仍然可用
- 如果前端没有传 `llm_config`，后端 fallback 到环境变量
- 现有部署不受影响

## 11. 安全考虑

- API Key 存储在 localStorage，依赖浏览器沙箱隔离
- HTTPS 传输加密
- 后端不记录 API Key 到日志
- 导入时提供"跳过 API Key"选项

## 12. 未来扩展

- 支持配置分组（按项目/场景）
- 支持配置同步到云端（可选）
- 支持模型性能对比和自动选择