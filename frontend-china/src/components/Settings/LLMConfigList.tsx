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
                  fill="text"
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