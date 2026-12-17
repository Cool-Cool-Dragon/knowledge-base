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
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${Math.random().toString(36).substr(2, 5)}`;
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