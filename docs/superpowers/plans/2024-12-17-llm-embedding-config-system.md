# LLM 和 Embedding 配置系统实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现灵活的多 LLM 和 Embedding 配置系统，支持用户在前端自定义模型配置，实时切换，并持久化到 localStorage。

**Architecture:** 前端存储配置到 localStorage，通过 FormData 传递给后端。后端 `get_llm()` 和 `get_embedding_model()` 支持从参数接收配置，保留环境变量作为 fallback。

**Tech Stack:** React + TypeScript (前端), FastAPI + Python (后端), localStorage (存储)

## Global Constraints

- 向后兼容：环境变量 `LLM_MODEL_CONFIG_*` 仍然可用
- API Key 不加密存储（依赖浏览器沙箱）
- 后端不记录 API Key 到日志
- Embedding 切换时检查向量索引兼容性

---

### Task 1: 后端 LLMConfig 数据类和 get_llm() 改造

**Files:**
- Modify: `backend-china/src/llm.py:1-100`

**Interfaces:**
- Produces: `LLMConfig` dataclass, 改造后的 `get_llm(model, llm_config)` 函数

- [ ] **Step 1: 在 llm.py 顶部添加 LLMConfig 数据类**

```python
# 在文件开头 imports 后添加
from dataclasses import dataclass

@dataclass
class LLMConfig:
    """LLM configuration passed from frontend"""
    model: str           # 实际模型名，如 "qwen-max"
    base_url: str        # API 端点
    api_key: str         # API 密钥
    max_tokens: int = 8192
```

- [ ] **Step 2: 改造 get_llm() 函数签名和实现**

替换现有的 `get_llm` 函数：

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
        env_key = f"LLM_MODEL_CONFIG_{model.upper().replace('.', '_').strip()}"
        env_value = get_value_from_env(env_key)
        if not env_value:
            err = f"Environment variable '{env_key}' is not defined as per format or missing"
            logging.error(err)
            raise Exception(err)
        parts = [p.strip() for p in env_value.split(",")]
        config = LLMConfig(
            model=parts[0],
            base_url=parts[1],
            api_key=parts[2],
            max_tokens=_parse_max_tokens(env_value)
        )
    else:
        raise Exception("Either llm_config or model must be provided")

    logging.info("Model: {}".format(config.model))
    callback_handler = UniversalTokenUsageHandler()
    callback_manager = CallbackManager([callback_handler])

    try:
        llm = ChatOpenAI(
            api_key=config.api_key,
            base_url=config.base_url,
            model=config.model,
            temperature=0,
            max_tokens=config.max_tokens,
            callbacks=callback_manager,
        )
    except Exception as e:
        err = f"Error while creating LLM '{config.model}': {str(e)}"
        logging.error(err)
        raise Exception(err)

    logging.info(f"Model created - Model Version: {config.model}")
    return llm, config.model, callback_handler
```

- [ ] **Step 3: 验证改造后的函数可以正常导入**

Run: `cd backend-china && python -c "from src.llm import get_llm, LLMConfig; print('OK')"`
Expected: 输出 "OK"

- [ ] **Step 4: Commit**

```bash
git add backend-china/src/llm.py
git commit -m "feat(backend): add LLMConfig dataclass and refactor get_llm()"
```

---

### Task 2: 后端配置解析辅助函数

**Files:**
- Modify: `backend-china/src/llm.py`

**Interfaces:**
- Consumes: `LLMConfig` from Task 1
- Produces: `parse_llm_config(llm_config_json: str) -> LLMConfig | None`

- [ ] **Step 1: 在 llm.py 添加 parse_llm_config 函数**

在 `LLMConfig` 类后添加：

```python
def parse_llm_config(llm_config_json: str) -> LLMConfig | None:
    """从 JSON 字符串解析 LLM 配置"""
    if not llm_config_json:
        return None

    try:
        config = json.loads(llm_config_json)
        return LLMConfig(
            model=config.get("model"),
            base_url=config.get("base_url"),
            api_key=config.get("api_key"),
            max_tokens=config.get("max_tokens", 8192)
        )
    except (json.JSONDecodeError, KeyError) as e:
        logging.warning(f"Failed to parse llm_config: {e}")
        return None
```

- [ ] **Step 2: 验证函数可以正常导入**

Run: `cd backend-china && python -c "from src.llm import parse_llm_config; print('OK')"`
Expected: 输出 "OK"

- [ ] **Step 3: Commit**

```bash
git add backend-china/src/llm.py
git commit -m "feat(backend): add parse_llm_config helper function"
```

---

### Task 3: 后端 EmbeddingConfig 数据类和改造

**Files:**
- Modify: `backend-china/src/shared/common_fn.py`

**Interfaces:**
- Produces: `EmbeddingConfig` dataclass, 改造后的 `get_user_embedding_model()` 函数

- [ ] **Step 1: 在 common_fn.py 添加 EmbeddingConfig 数据类**

在文件开头 imports 后添加：

```python
from dataclasses import dataclass

@dataclass
class EmbeddingConfig:
    """Embedding configuration passed from frontend"""
    provider: str        # 'sentence-transformer' | 'qwen' | 'tencent' | 'openai'
    model: str
    api_key: str = None
    base_url: str = None
```

- [ ] **Step 2: 查找现有的 get_user_embedding_model 函数**

Run: `grep -n "def get_user_embedding_model" backend-china/src/shared/common_fn.py`

记录行号，下一步修改。

- [ ] **Step 3: 改造 get_user_embedding_model 函数**

修改函数签名，添加 `config: EmbeddingConfig = None` 参数：

```python
def get_user_embedding_model(config: EmbeddingConfig = None):
    """
    获取用户的 Embedding 模型实例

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

    # 根据 provider 返回对应的 embedding 模型
    if provider == "sentence-transformer":
        return _get_sentence_transformer_embedding(model_name)
    elif provider == "openai":
        return OpenAIEmbeddings(
            model=model_name,
            api_key=config.api_key if config else None,
            base_url=config.base_url if config else None
        )
    # ... 其他 provider 的处理
    else:
        raise ValueError(f"Unsupported embedding provider: {provider}")
```

注意：需要查看现有实现并适配，保持向后兼容。

- [ ] **Step 4: 添加 parse_embedding_config 辅助函数**

```python
def parse_embedding_config(embedding_config_json: str) -> EmbeddingConfig | None:
    """从 JSON 字符串解析 Embedding 配置"""
    if not embedding_config_json:
        return None

    try:
        config = json.loads(embedding_config_json)
        return EmbeddingConfig(
            provider=config.get("provider"),
            model=config.get("model"),
            api_key=config.get("api_key"),
            base_url=config.get("base_url")
        )
    except (json.JSONDecodeError, KeyError) as e:
        logging.warning(f"Failed to parse embedding_config: {e}")
        return None
```

- [ ] **Step 5: 验证改造后的函数可以正常导入**

Run: `cd backend-china && python -c "from src.shared.common_fn import EmbeddingConfig, parse_embedding_config; print('OK')"`
Expected: 输出 "OK"

- [ ] **Step 6: Commit**

```bash
git add backend-china/src/shared/common_fn.py
git commit -m "feat(backend): add EmbeddingConfig dataclass and refactor get_user_embedding_model()"
```

---

### Task 4: 后端新增 /check_vector_index 接口

**Files:**
- Modify: `backend-china/score.py`

**Interfaces:**
- Consumes: Neo4j graph 连接
- Produces: POST `/check_vector_index` 接口

- [ ] **Step 1: 在 score.py 添加 check_vector_index 接口**

在文件中合适位置添加：

```python
@app.post("/check_vector_index")
async def check_vector_index(
    credentials: Neo4jCredentials = Depends(get_neo4j_credentials_from_session)
):
    """检查当前数据库是否有向量索引"""
    try:
        graph = Neo4jGraph(
            url=credentials.uri,
            username=credentials.userName,
            password=base64.b64decode(credentials.password).decode('utf-8'),
            database=credentials.database
        )

        # 查询向量索引
        result = graph.query("""
            SHOW INDEXES YIELD name, type, labelsOrTypes, properties
            WHERE type = 'VECTOR' OR type = 'vector'
            RETURN name, labelsOrTypes, properties
        """)

        if not result:
            return {"has_vector_index": False, "dimension": None}

        # 尝试获取维度（从索引选项或实际数据）
        index_name = result[0]["name"] if result else None
        dimension = None

        # 查询一个 chunk 的 embedding 维度
        chunk_result = graph.query("""
            MATCH (c:Chunk)
            WHERE c.chunk_embedding IS NOT NULL
            RETURN size(c.chunk_embedding) as dimension
            LIMIT 1
        """)

        if chunk_result:
            dimension = chunk_result[0]["dimension"]

        return {
            "has_vector_index": True,
            "dimension": dimension,
            "index_name": index_name
        }

    except Exception as e:
        logging.error(f"Error checking vector index: {e}")
        raise HTTPException(status_code=500, detail=str(e))
```

- [ ] **Step 2: 验证接口可以正常访问**

启动后端服务后：
Run: `curl -X POST http://localhost:8000/check_vector_index -H "Content-Type: application/json"`
Expected: 返回 JSON 响应

- [ ] **Step 3: Commit**

```bash
git add backend-china/score.py
git commit -m "feat(backend): add /check_vector_index endpoint"
```

---

### Task 5: 后端修改 main.py 中的 get_graph_from_llm 调用

**Files:**
- Modify: `backend-china/src/main.py:398`

**Interfaces:**
- Consumes: `parse_llm_config` from Task 2, `LLMConfig` from Task 1
- Produces: 支持 llm_config 参数的文件处理流程

- [ ] **Step 1: 查找 get_graph_from_llm 的调用位置**

Run: `grep -n "get_graph_from_llm" backend-china/src/main.py`

- [ ] **Step 2: 修改调用以支持 llm_config**

找到调用 `get_graph_from_llm` 的地方，修改为：

```python
# 在调用前解析配置
llm_config = parse_llm_config(llm_config_json) if llm_config_json else None

# 修改 get_graph_from_llm 调用
graph_documents, token_usage = await get_graph_from_llm(
    model,
    chunkId_chunkDoc_list,
    allowedNodes,
    allowedRelationship,
    chunks_to_combine,
    additional_instructions,
    llm_config=llm_config  # 新增参数
)
```

注意：需要同时修改 `get_graph_from_llm` 函数签名以接受 `llm_config` 参数。

- [ ] **Step 3: 修改 get_graph_from_llm 函数**

在 `src/llm.py` 中修改：

```python
async def get_graph_from_llm(
    model,
    chunkId_chunkDoc_list,
    allowedNodes,
    allowedRelationship,
    chunks_to_combine,
    additional_instructions=None,
    llm_config: LLMConfig = None  # 新增
):
    try:
        llm, model_name, callback_handler = get_llm(model, llm_config=llm_config)
        # ... 其余代码不变
```

- [ ] **Step 4: 验证代码可以正常导入**

Run: `cd backend-china && python -c "from src.llm import get_graph_from_llm; print('OK')"`
Expected: 输出 "OK"

- [ ] **Step 5: Commit**

```bash
git add backend-china/src/llm.py backend-china/src/main.py
git commit -m "feat(backend): support llm_config in get_graph_from_llm"
```

---

### Task 6: 前端类型定义

**Files:**
- Create: `frontend-china/src/types/llmConfig.ts`

**Interfaces:**
- Produces: `LLMProviderPreset`, `UserLLMConfig`, `UserEmbeddingConfig`, `AppConfig` 类型

- [ ] **Step 1: 创建类型定义文件**

```typescript
// frontend-china/src/types/llmConfig.ts

// 厂商预置配置
export interface LLMProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  recommendedModels: string[];
  icon?: string;
}

// 用户 LLM 配置
export interface UserLLMConfig {
  id: string;
  name: string;
  provider: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  maxTokens?: number;
  createdAt: number;
}

// Embedding 配置
export interface UserEmbeddingConfig {
  id: string;
  provider: 'sentence-transformer' | 'qwen' | 'tencent' | 'openai' | 'custom';
  model: string;
  dimension: number;
  apiKey?: string;
  baseUrl?: string;
}

// 应用配置存储结构
export interface AppConfig {
  version: string;
  llmConfigs: UserLLMConfig[];
  selectedLLMId: string | null;
  embeddingConfig: UserEmbeddingConfig | null;
}
```

- [ ] **Step 2: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 3: Commit**

```bash
git add frontend-china/src/types/llmConfig.ts
git commit -m "feat(frontend): add LLM config type definitions"
```

---

### Task 7: 前端 configStorage 工具

**Files:**
- Create: `frontend-china/src/utils/configStorage.ts`

**Interfaces:**
- Consumes: `AppConfig`, `UserLLMConfig`, `UserEmbeddingConfig` from Task 6
- Produces: `loadConfig()`, `saveConfig()`, `addLLMConfig()`, `updateLLMConfig()`, `deleteLLMConfig()`, `selectLLMConfig()`, `exportConfigs()`, `importConfigs()`

- [ ] **Step 1: 创建 configStorage.ts**

```typescript
// frontend-china/src/utils/configStorage.ts
import {
  AppConfig,
  UserLLMConfig,
  UserEmbeddingConfig,
} from '../types/llmConfig';

const STORAGE_KEY = 'cool-kb-config';
const CONFIG_VERSION = '1.0';

const defaultConfig: AppConfig = {
  version: CONFIG_VERSION,
  llmConfigs: [],
  selectedLLMId: null,
  embeddingConfig: null,
};

export function loadConfig(): AppConfig {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return { ...defaultConfig };

    const config = JSON.parse(stored) as AppConfig;

    // 版本迁移逻辑（未来扩展）
    if (config.version !== CONFIG_VERSION) {
      // TODO: 处理版本迁移
      return { ...defaultConfig };
    }

    return config;
  } catch (error) {
    console.error('Failed to load config:', error);
    return { ...defaultConfig };
  }
}

export function saveConfig(config: AppConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (error) {
    console.error('Failed to save config:', error);
  }
}

export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export function addLLMConfig(
  config: Omit<UserLLMConfig, 'id' | 'createdAt'>
): UserLLMConfig {
  const appConfig = loadConfig();
  const newConfig: UserLLMConfig = {
    ...config,
    id: generateId(),
    createdAt: Date.now(),
  };

  appConfig.llmConfigs.push(newConfig);
  saveConfig(appConfig);

  return newConfig;
}

export function updateLLMConfig(
  id: string,
  updates: Partial<UserLLMConfig>
): void {
  const appConfig = loadConfig();
  const index = appConfig.llmConfigs.findIndex((c) => c.id === id);

  if (index !== -1) {
    appConfig.llmConfigs[index] = {
      ...appConfig.llmConfigs[index],
      ...updates,
    };
    saveConfig(appConfig);
  }
}

export function deleteLLMConfig(id: string): void {
  const appConfig = loadConfig();
  appConfig.llmConfigs = appConfig.llmConfigs.filter((c) => c.id !== id);

  if (appConfig.selectedLLMId === id) {
    appConfig.selectedLLMId = null;
  }

  saveConfig(appConfig);
}

export function selectLLMConfig(id: string): void {
  const appConfig = loadConfig();
  appConfig.selectedLLMId = id;
  saveConfig(appConfig);
}

export function setEmbeddingConfig(
  config: UserEmbeddingConfig | null
): void {
  const appConfig = loadConfig();
  appConfig.embeddingConfig = config;
  saveConfig(appConfig);
}

export function exportConfigs(): string {
  const config = loadConfig();
  const exportData = {
    version: CONFIG_VERSION,
    exportedAt: new Date().toISOString(),
    llmConfigs: config.llmConfigs.map((c) => ({
      name: c.name,
      provider: c.provider,
      model: c.model,
      baseUrl: c.baseUrl,
      apiKey: c.apiKey,
      maxTokens: c.maxTokens,
    })),
    embeddingConfig: config.embeddingConfig,
  };

  return JSON.stringify(exportData, null, 2);
}

export function importConfigs(
  json: string,
  options: { includeApiKeys: boolean }
): { success: boolean; message: string } {
  try {
    const data = JSON.parse(json);

    if (!data.llmConfigs || !Array.isArray(data.llmConfigs)) {
      return { success: false, message: 'Invalid config format' };
    }

    const appConfig = loadConfig();

    for (const imported of data.llmConfigs) {
      const newConfig: UserLLMConfig = {
        id: generateId(),
        name: imported.name,
        provider: imported.provider,
        model: imported.model,
        baseUrl: imported.baseUrl,
        apiKey: options.includeApiKeys ? imported.apiKey : '',
        maxTokens: imported.maxTokens,
        createdAt: Date.now(),
      };
      appConfig.llmConfigs.push(newConfig);
    }

    if (data.embeddingConfig) {
      appConfig.embeddingConfig = data.embeddingConfig;
    }

    saveConfig(appConfig);
    return { success: true, message: 'Configuration imported successfully' };
  } catch (error) {
    return {
      success: false,
      message: `Failed to import: ${error instanceof Error ? error.message : 'Unknown error'}`,
    };
  }
}
```

- [ ] **Step 2: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 3: Commit**

```bash
git add frontend-china/src/utils/configStorage.ts
git commit -m "feat(frontend): add configStorage utility for localStorage operations"
```

---

### Task 8: 前端 LLMConfigContext

**Files:**
- Create: `frontend-china/src/context/LLMConfigContext.tsx`

**Interfaces:**
- Consumes: `configStorage` functions from Task 7, types from Task 6
- Produces: `LLMConfigProvider`, `useLLMConfig` hook

- [ ] **Step 1: 创建 LLMConfigContext.tsx**

```typescript
// frontend-china/src/context/LLMConfigContext.tsx
import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { UserLLMConfig, UserEmbeddingConfig } from '../types/llmConfig';
import * as configStorage from '../utils/configStorage';

interface LLMConfigContextType {
  configs: UserLLMConfig[];
  selectedConfig: UserLLMConfig | null;
  embeddingConfig: UserEmbeddingConfig | null;

  addConfig: (config: Omit<UserLLMConfig, 'id' | 'createdAt'>) => void;
  updateConfig: (id: string, config: Partial<UserLLMConfig>) => void;
  deleteConfig: (id: string) => void;
  selectConfig: (id: string) => void;
  setEmbeddingConfig: (config: UserEmbeddingConfig | null) => void;

  exportConfigs: () => string;
  importConfigs: (json: string, options: { includeApiKeys: boolean }) => { success: boolean; message: string };
}

const LLMConfigContext = createContext<LLMConfigContextType | undefined>(undefined);

export function LLMConfigProvider({ children }: { children: ReactNode }) {
  const [configs, setConfigs] = useState<UserLLMConfig[]>([]);
  const [selectedConfig, setSelectedConfig] = useState<UserLLMConfig | null>(null);
  const [embeddingConfig, setEmbeddingConfigState] = useState<UserEmbeddingConfig | null>(null);

  useEffect(() => {
    const appConfig = configStorage.loadConfig();
    setConfigs(appConfig.llmConfigs);
    setEmbeddingConfigState(appConfig.embeddingConfig);

    if (appConfig.selectedLLMId) {
      const selected = appConfig.llmConfigs.find((c) => c.id === appConfig.selectedLLMId);
      setSelectedConfig(selected || null);
    }
  }, []);

  const addConfig = (config: Omit<UserLLMConfig, 'id' | 'createdAt'>) => {
    const newConfig = configStorage.addLLMConfig(config);
    setConfigs((prev) => [...prev, newConfig]);
    // 自动选中新添加的配置
    selectConfig(newConfig.id);
  };

  const updateConfig = (id: string, updates: Partial<UserLLMConfig>) => {
    configStorage.updateLLMConfig(id, updates);
    setConfigs((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...updates } : c))
    );

    if (selectedConfig?.id === id) {
      setSelectedConfig((prev) => (prev ? { ...prev, ...updates } : null));
    }
  };

  const deleteConfig = (id: string) => {
    configStorage.deleteLLMConfig(id);
    setConfigs((prev) => prev.filter((c) => c.id !== id));

    if (selectedConfig?.id === id) {
      setSelectedConfig(null);
    }
  };

  const selectConfig = (id: string) => {
    configStorage.selectLLMConfig(id);
    const config = configs.find((c) => c.id === id) || null;
    setSelectedConfig(config);
  };

  const setEmbeddingConfig = (config: UserEmbeddingConfig | null) => {
    configStorage.setEmbeddingConfig(config);
    setEmbeddingConfigState(config);
  };

  const exportConfigs = () => configStorage.exportConfigs();

  const importConfigs = (json: string, options: { includeApiKeys: boolean }) => {
    const result = configStorage.importConfigs(json, options);
    if (result.success) {
      const appConfig = configStorage.loadConfig();
      setConfigs(appConfig.llmConfigs);
      setEmbeddingConfigState(appConfig.embeddingConfig);
    }
    return result;
  };

  return (
    <LLMConfigContext.Provider
      value={{
        configs,
        selectedConfig,
        embeddingConfig,
        addConfig,
        updateConfig,
        deleteConfig,
        selectConfig,
        setEmbeddingConfig,
        exportConfigs,
        importConfigs,
      }}
    >
      {children}
    </LLMConfigContext.Provider>
  );
}

export function useLLMConfig() {
  const context = useContext(LLMConfigContext);
  if (!context) {
    throw new Error('useLLMConfig must be used within LLMConfigProvider');
  }
  return context;
}
```

- [ ] **Step 2: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 3: Commit**

```bash
git add frontend-china/src/context/LLMConfigContext.tsx
git commit -m "feat(frontend): add LLMConfigContext for state management"
```

---

### Task 9: 前端厂商预置数据

**Files:**
- Create: `frontend-china/src/utils/llmProviderPresets.ts`

**Interfaces:**
- Produces: `LLM_PROVIDER_PRESETS` 常量

- [ ] **Step 1: 创建 llmProviderPresets.ts**

```typescript
// frontend-china/src/utils/llmProviderPresets.ts
import { LLMProviderPreset } from '../types/llmConfig';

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

export function getProviderById(id: string): LLMProviderPreset | undefined {
  return LLM_PROVIDER_PRESETS.find((p) => p.id === id);
}
```

- [ ] **Step 2: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 3: Commit**

```bash
git add frontend-china/src/utils/llmProviderPresets.ts
git commit -m "feat(frontend): add LLM provider presets"
```

---

### Task 10: 前端 API 拦截器改造

**Files:**
- Modify: `frontend-china/src/API/Index.ts`

**Interfaces:**
- Consumes: `getSelectedLLMConfig` from configStorage
- Produces: 自动注入 llm_config 到 FormData

- [ ] **Step 1: 在 API/Index.ts 添加 LLM 配置获取函数**

在文件顶部添加：

```typescript
import { loadConfig } from '../utils/configStorage';

function getSelectedLLMConfig() {
  const config = loadConfig();
  if (!config.selectedLLMId) return null;

  const llmConfig = config.llmConfigs.find((c) => c.id === config.selectedLLMId);
  if (!llmConfig) return null;

  // 返回后端需要的格式
  return {
    model: llmConfig.model,
    base_url: llmConfig.baseUrl,
    api_key: llmConfig.apiKey,
    max_tokens: llmConfig.maxTokens || 8192,
  };
}
```

- [ ] **Step 2: 修改请求拦截器**

在现有的 `api.interceptors.request.use` 回调中，添加 LLM 配置注入：

```typescript
api.interceptors.request.use(
  async (config) => {
    // ... 现有的 token 和 credentials 注入逻辑 ...

    // 注入 LLM 配置
    const llmConfig = getSelectedLLMConfig();
    if (llmConfig && config.data instanceof FormData) {
      if (!config.data.has('llm_config')) {
        config.data.append('llm_config', JSON.stringify(llmConfig));
      }
    }

    // ... 其余代码 ...
    return config;
  },
  // ...
);
```

- [ ] **Step 3: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 4: Commit**

```bash
git add frontend-china/src/API/Index.ts
git commit -m "feat(frontend): inject LLM config into API requests"
```

---

### Task 11: 前端设置页面 — LLMConfigList 组件

**Files:**
- Create: `frontend-china/src/components/Settings/LLMConfigList.tsx`

**Interfaces:**
- Consumes: `useLLMConfig` hook from Task 8
- Produces: LLM 配置列表组件

- [ ] **Step 1: 创建 LLMConfigList.tsx**

```typescript
// frontend-china/src/components/Settings/LLMConfigList.tsx
import React from 'react';
import { useLLMConfig } from '../../context/LLMConfigContext';
import { getProviderById } from '../../utils/llmProviderPresets';
import { Button } from '@neo4j-ndl/react';

export function LLMConfigList() {
  const { configs, selectedConfig, selectConfig, deleteConfig } = useLLMConfig();

  if (configs.length === 0) {
    return (
      <div className="p-4 text-center text-gray-500">
        暂无 LLM 配置，点击"添加模型"开始配置
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {configs.map((config) => {
        const provider = getProviderById(config.provider);
        const isSelected = selectedConfig?.id === config.id;

        return (
          <div
            key={config.id}
            className={`p-3 rounded-lg border cursor-pointer transition-colors ${
              isSelected
                ? 'border-blue-500 bg-blue-50'
                : 'border-gray-200 hover:border-gray-300'
            }`}
            onClick={() => selectConfig(config.id)}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium">{config.name}</div>
                <div className="text-sm text-gray-500">
                  {provider?.name || config.provider} · {config.model}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isSelected && (
                  <span className="text-xs text-blue-600">当前使用</span>
                )}
                <Button
                  variant="teritary"
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm('确定要删除这个配置吗？')) {
                      deleteConfig(config.id);
                    }
                  }}
                >
                  删除
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 3: Commit**

```bash
git add frontend-china/src/components/Settings/LLMConfigList.tsx
git commit -m "feat(frontend): add LLMConfigList component"
```

---

### Task 12: 前端设置页面 — LLMConfigWizard 组件

**Files:**
- Create: `frontend-china/src/components/Settings/LLMConfigWizard.tsx`

**Interfaces:**
- Consumes: `useLLMConfig` hook, `LLM_PROVIDER_PRESETS`
- Produces: 添加模型向导组件

- [ ] **Step 1: 创建 LLMConfigWizard.tsx**

```typescript
// frontend-china/src/components/Settings/LLMConfigWizard.tsx
import React, { useState } from 'react';
import {
  Dialog,
  Button,
  TextInput,
  Select,
  Typography,
} from '@neo4j-ndl/react';
import { useLLMConfig } from '../../context/LLMConfigContext';
import { LLM_PROVIDER_PRESETS, getProviderById } from '../../utils/llmProviderPresets';

interface LLMConfigWizardProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LLMConfigWizard({ isOpen, onClose }: LLMConfigWizardProps) {
  const { addConfig } = useLLMConfig();
  const [step, setStep] = useState(1);
  const [selectedProvider, setSelectedProvider] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    model: '',
    baseUrl: '',
    apiKey: '',
    maxTokens: 8192,
  });

  const provider = getProviderById(selectedProvider);

  const handleProviderSelect = (providerId: string) => {
    setSelectedProvider(providerId);
    const p = getProviderById(providerId);
    setFormData((prev) => ({
      ...prev,
      baseUrl: p?.baseUrl || '',
      model: p?.recommendedModels[0] || '',
      name: p?.name || '',
    }));
    setStep(2);
  };

  const handleSubmit = () => {
    addConfig({
      name: formData.name,
      provider: selectedProvider,
      model: formData.model,
      baseUrl: formData.baseUrl,
      apiKey: formData.apiKey,
      maxTokens: formData.maxTokens,
    });
    onClose();
    setStep(1);
    setFormData({ name: '', model: '', baseUrl: '', apiKey: '', maxTokens: 8192 });
    setSelectedProvider('');
  };

  return (
    <Dialog isOpen={isOpen} onClose={onClose}>
      <Dialog.Header>添加大模型配置</Dialog.Header>
      <Dialog.Content>
        {step === 1 && (
          <div className="space-y-2">
            <Typography variant="body-medium" className="mb-4">
              选择模型厂商：
            </Typography>
            {LLM_PROVIDER_PRESETS.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-lg border border-gray-200 cursor-pointer hover:border-blue-500 hover:bg-blue-50"
                onClick={() => handleProviderSelect(p.id)}
              >
                <div className="font-medium">{p.name}</div>
                {p.recommendedModels.length > 0 && (
                  <div className="text-sm text-gray-500">
                    推荐: {p.recommendedModels.slice(0, 3).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <Typography variant="body-medium">
              配置 {provider?.name}
            </Typography>

            <TextInput
              label="配置名称"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="我的通义"
            />

            <TextInput
              label="API Base URL"
              value={formData.baseUrl}
              onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
              placeholder="https://api.example.com/v1"
            />

            {provider && provider.recommendedModels.length > 0 ? (
              <Select
                label="模型名称"
                value={formData.model}
                onChange={(e) => setFormData({ ...formData, model: e.target.value })}
              >
                {provider.recommendedModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            ) : (
              <TextInput
                label="模型名称"
                value={formData.model}
                onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                placeholder="model-name"
              />
            )}

            <TextInput
              label="API Key"
              type="password"
              value={formData.apiKey}
              onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
              placeholder="sk-..."
            />

            <div className="flex justify-between pt-4">
              <Button variant="teritary" onClick={() => setStep(1)}>
                上一步
              </Button>
              <Button
                variant="primary"
                onClick={handleSubmit}
                disabled={!formData.name || !formData.baseUrl || !formData.model || !formData.apiKey}
              >
                完成
              </Button>
            </div>
          </div>
        )}
      </Dialog.Content>
    </Dialog>
  );
}
```

- [ ] **Step 2: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 3: Commit**

```bash
git add frontend-china/src/components/Settings/LLMConfigWizard.tsx
git commit -m "feat(frontend): add LLMConfigWizard component"
```

---

### Task 13: 前端设置页面 — SettingsPage 主组件

**Files:**
- Create: `frontend-china/src/components/Settings/SettingsPage.tsx`

**Interfaces:**
- Consumes: `LLMConfigList`, `LLMConfigWizard`
- Produces: 设置页面入口

- [ ] **Step 1: 创建 SettingsPage.tsx**

```typescript
// frontend-china/src/components/Settings/SettingsPage.tsx
import React, { useState } from 'react';
import { Button, Typography } from '@neo4j-ndl/react';
import { LLMConfigList } from './LLMConfigList';
import { LLMConfigWizard } from './LLMConfigWizard';

export function SettingsPage() {
  const [isWizardOpen, setIsWizardOpen] = useState(false);

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <Typography variant="h1">设置</Typography>
      </div>

      <div className="space-y-8">
        {/* LLM 配置区域 */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <Typography variant="h2">大模型配置</Typography>
            <Button variant="primary" onClick={() => setIsWizardOpen(true)}>
              添加模型
            </Button>
          </div>
          <LLMConfigList />
        </section>

        {/* Embedding 配置区域（后续任务实现） */}
        <section>
          <Typography variant="h2" className="mb-4">
            Embedding 模型配置
          </Typography>
          <div className="p-4 text-center text-gray-500 border rounded-lg">
            Embedding 配置功能开发中...
          </div>
        </section>

        {/* 导入导出区域（后续任务实现） */}
        <section>
          <Typography variant="h2" className="mb-4">
            配置导入导出
          </Typography>
          <div className="p-4 text-center text-gray-500 border rounded-lg">
            导入导出功能开发中...
          </div>
        </section>
      </div>

      <LLMConfigWizard isOpen={isWizardOpen} onClose={() => setIsWizardOpen(false)} />
    </div>
  );
}
```

- [ ] **Step 2: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 3: Commit**

```bash
git add frontend-china/src/components/Settings/SettingsPage.tsx
git commit -m "feat(frontend): add SettingsPage component"
```

---

### Task 14: 前端路由和 Header 入口

**Files:**
- Modify: `frontend-china/src/App.tsx`
- Modify: `frontend-china/src/components/Layout/Header.tsx`

**Interfaces:**
- Consumes: `SettingsPage` from Task 13
- Produces: `/settings` 路由和 Header 设置按钮

- [ ] **Step 1: 在 App.tsx 添加路由**

```typescript
// 在文件顶部添加 import
import { SettingsPage } from './components/Settings/SettingsPage';

// 在 Routes 中添加
<Route path="/settings" element={<SettingsPage />} />
```

- [ ] **Step 2: 在 Header.tsx 添加设置按钮**

找到 Header 组件中的按钮区域，添加设置按钮：

```typescript
// 在文件顶部添加 import
import { SettingsIconOutline } from '@neo4j-ndl/react/icons';
import { useNavigate } from 'react-router-dom';

// 在组件内部
const navigate = useNavigate();

// 在按钮区域添加
<IconButton ariaLabel="settings" isClean onClick={() => navigate('/settings')}>
  <SettingsIconOutline />
</IconButton>
```

- [ ] **Step 3: 在 Home.tsx 包裹 LLMConfigProvider**

```typescript
// 在文件顶部添加 import
import { LLMConfigProvider } from './context/LLMConfigContext';

// 在组件 render 中包裹
<LLMConfigProvider>
  {/* 现有的内容 */}
</LLMConfigProvider>
```

- [ ] **Step 4: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 5: Commit**

```bash
git add frontend-china/src/App.tsx frontend-china/src/components/Layout/Header.tsx frontend-china/src/Home.tsx
git commit -m "feat(frontend): add settings route and header button"
```

---

### Task 15: 前端模型选择器改造

**Files:**
- Modify: 找到使用 `llms` 或 `prodllms` 的组件

**Interfaces:**
- Consumes: `useLLMConfig` hook
- Produces: 动态模型选择器

- [ ] **Step 1: 查找模型选择器的使用位置**

Run: `grep -rn "llms\|prodllms" frontend-china/src/components --include="*.tsx" | head -10`

- [ ] **Step 2: 改造模型选择器**

找到使用模型列表的组件，修改为从 `useLLMConfig` 获取：

```typescript
// 改造前
import { llms, prodllms } from '../../utils/Constants';
const models = (import.meta.env.VITE_ENV === 'PROD' ? prodllms : llms);

// 改造后
import { useLLMConfig } from '../../context/LLMConfigContext';
const { configs, selectedConfig, selectConfig } = useLLMConfig();
```

- [ ] **Step 3: 验证 TypeScript 编译**

Run: `cd frontend-china && yarn run build`
Expected: 编译成功

- [ ] **Step 4: Commit**

```bash
git add frontend-china/src/components/
git commit -m "feat(frontend): integrate dynamic model selector with LLMConfig"
```

---

### Task 16: 后端修改 chat_bot 接口支持 llm_config

**Files:**
- Modify: `backend-china/score.py`

**Interfaces:**
- Consumes: `parse_llm_config` from Task 2
- Produces: `/chat_bot` 接口支持 llm_config 参数

- [ ] **Step 1: 查找 chat_bot 接口定义**

Run: `grep -n "@app.post(\"/chat_bot\")" backend-china/score.py`

- [ ] **Step 2: 添加 llm_config 参数**

在 `chat_bot` 函数签名中添加：

```python
@app.post("/chat_bot")
async def chat_bot(
    # ... 现有参数 ...
    llm_config: str = Form(None),  # 新增
):
```

- [ ] **Step 3: 在函数内部解析配置并传递给 QA_RAG**

```python
from src.llm import parse_llm_config

# 在函数内部
config = parse_llm_config(llm_config)
# 传递给 QA_RAG 或相关函数
```

- [ ] **Step 4: 验证代码可以正常导入**

Run: `cd backend-china && python -c "from score import app; print('OK')"`
Expected: 输出 "OK"

- [ ] **Step 5: Commit**

```bash
git add backend-china/score.py
git commit -m "feat(backend): support llm_config in /chat_bot endpoint"
```

---

### Task 17: 验证端到端流程

**Files:**
- 无新文件，测试现有功能

**Interfaces:**
- Consumes: 所有之前的任务
- Produces: 验证完整流程

- [ ] **Step 1: 启动后端服务**

Run: `cd backend-china && uvicorn score:app --reload`

- [ ] **Step 2: 启动前端开发服务器**

Run: `cd frontend-china && yarn run dev`

- [ ] **Step 3: 测试添加 LLM 配置**

1. 打开浏览器访问前端
2. 点击 Header 中的设置按钮
3. 点击"添加模型"
4. 选择厂商，填写配置
5. 验证配置保存成功

- [ ] **Step 4: 测试模型切换**

1. 在设置页面切换不同模型
2. 验证选中状态正确更新

- [ ] **Step 5: 测试聊天功能**

1. 打开聊天窗口
2. 选择已配置的模型
3. 发送消息
4. 验证后端收到 llm_config 参数

- [ ] **Step 6: Commit 最终验证**

```bash
git add -A
git commit -m "test: verify end-to-end LLM config flow"
```

---

## 后续任务（Embedding 配置和导入导出）

这些任务在核心 LLM 配置功能完成后实现：

- Task 18: EmbeddingConfig 前端组件
- Task 19: 向量索引检查集成
- Task 20: 配置导入导出界面

---

**Plan complete and saved to `docs/superpowers/plans/2024-12-17-llm-embedding-config-system.md`. Two execution options:**

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

**Which approach?**