import { useLLMConfig } from '../../context/LLMConfigContext';
import { getProviderById } from '../../utils/llmProviderPresets';
import { Typography } from '@neo4j-ndl/react';
import { TrashIconOutline } from '@neo4j-ndl/react/icons';

export function LLMConfigList() {
  const { configs, selectedConfig, selectConfig, deleteConfig } = useLLMConfig();

  if (configs.length === 0) {
    return (
      <div className='p-8 text-center n-bg-palette-neutral-bg-weak rounded-lg'>
        <Typography variant='body-medium' className='n-text-palette-neutral-text-weak'>
          暂无配置，点击上方"添加模型"按钮开始
        </Typography>
      </div>
    );
  }

  return (
    <div className='space-y-2'>
      {configs.map((config) => {
        const provider = getProviderById(config.provider);
        const isSelected = selectedConfig?.id === config.id;

        return (
          <div
            key={config.id}
            onClick={() => selectConfig(config.id)}
            className={`
              group flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors
              ${isSelected
                ? 'n-bg-palette-primary-bg-weak border-2 n-border-palette-primary-border-strong'
                : 'n-bg-palette-neutral-bg-weak border-2 border-transparent hover:n-bg-palette-neutral-bg-strong'
              }
            `}
          >
            {/* Provider avatar */}
            <div className={`
              w-10 h-10 rounded-lg flex items-center justify-center shrink-0
              ${isSelected
                ? 'n-bg-palette-primary-bg-strong n-text-palette-primary-text-inverse'
                : 'n-bg-palette-neutral-bg-strong n-text-palette-neutral-text-default'
              }
            `}>
              <Typography variant='body-medium' className='font-semibold'>
                {provider?.name?.charAt(0) || config.provider.charAt(0).toUpperCase()}
              </Typography>
            </div>

            {/* Config info */}
            <div className='flex-1 min-w-0'>
              <div className='flex items-center gap-2'>
                <Typography variant='body-medium' className='font-medium truncate'>
                  {config.name}
                </Typography>
                {isSelected && (
                  <span className='shrink-0 px-2 py-0.5 text-[11px] rounded-full n-bg-palette-primary-bg-selected n-text-palette-primary-text'>
                    使用中
                  </span>
                )}
              </div>
              <Typography variant='body-small' className='n-text-palette-neutral-text-weak truncate'>
                {provider?.name || config.provider} · {config.model}
              </Typography>
            </div>

            {/* Delete button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (confirm('确定要删除这个配置吗？')) {
                  deleteConfig(config.id);
                }
              }}
              className='opacity-0 group-hover:opacity-100 p-1.5 rounded n-text-palette-neutral-text-weak hover:n-text-palette-danger-text-strong hover:n-bg-palette-danger-bg-weak transition-all'
            >
              <TrashIconOutline />
            </button>
          </div>
        );
      })}
    </div>
  );
}