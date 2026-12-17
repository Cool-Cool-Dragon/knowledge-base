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