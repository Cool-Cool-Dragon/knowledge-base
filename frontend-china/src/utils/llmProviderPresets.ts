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