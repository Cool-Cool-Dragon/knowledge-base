// frontend-china/src/context/LLMConfigContext.tsx
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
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
    // 直接设置选中的配置，避免 stale closure 问题
    configStorage.selectLLMConfig(newConfig.id);
    setSelectedConfig(newConfig);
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
      // 更新 selectedConfig
      if (appConfig.selectedLLMId) {
        const selected = appConfig.llmConfigs.find((c) => c.id === appConfig.selectedLLMId);
        setSelectedConfig(selected || null);
      }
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