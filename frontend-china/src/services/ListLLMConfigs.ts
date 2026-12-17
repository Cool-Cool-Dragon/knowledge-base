import api from '../API/Index';

export interface BackendLLMConfig {
  key: string;
  model: string;
  base_url: string;
  api_key: string;
  has_api_key: boolean;
}

export async function listBackendLLMConfigs(): Promise<BackendLLMConfig[]> {
  const response = await api.get('/list_llm_configs');
  if (response.data?.success) {
    return response.data.data;
  }
  return [];
}