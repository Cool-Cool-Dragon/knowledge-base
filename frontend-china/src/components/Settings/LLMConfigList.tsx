import { useLLMConfig } from '../../context/LLMConfigContext';
import { getProviderById } from '../../utils/llmProviderPresets';
import { Button, Typography } from '@neo4j-ndl/react';
import { CheckCircleIconOutline, TrashIconOutline } from '@neo4j-ndl/react/icons';

export function LLMConfigList() {
  const { configs, selectedConfig, selectConfig, deleteConfig } = useLLMConfig();

  if (configs.length === 0) {
    return (
      <div className='py-12 text-center'>
        <div className='w-16 h-16 mx-auto mb-4 rounded-full n-bg-palette-neutral-bg-strong flex items-center justify-center'>
          <svg width='24' height='24' viewBox='0 0 24 24' fill='none' className='n-text-palette-neutral-text-weak'>
            <path d='M12 6V18M6 12H18' stroke='currentColor' strokeWidth='2' strokeLinecap='round'/>
          </svg>
        </div>
        <Typography variant='body-medium' className='n-text-palette-neutral-text-weak mb-2'>
          暂无大模型配置
        </Typography>
        <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
          点击上方"添加模型"按钮开始配置
        </Typography>
      </div>
    );
  }

  return (
    <div className='space-y-3'>
      {configs.map((config) => {
        const provider = getProviderById(config.provider);
        const isSelected = selectedConfig?.id === config.id;

        return (
          <div
            key={config.id}
            className={`
              group relative p-4 rounded-lg border-2 cursor-pointer transition-all duration-200
              ${isSelected
                ? 'n-border-palette-primary-border-strong n-bg-palette-primary-bg-weak'
                : 'n-border-palette-neutral-border-weak n-bg-palette-neutral-bg-default hover:n-border-palette-neutral-border-strong'
              }
            `}
            onClick={() => selectConfig(config.id)}
          >
            <div className='flex items-center justify-between'>
              <div className='flex items-center gap-4'>
                {/* Provider icon */}
                <div className={`
                  w-12 h-12 rounded-lg flex items-center justify-center text-lg font-bold
                  ${isSelected
                    ? 'n-bg-palette-primary-bg-strong n-text-palette-primary-text-inverse'
                    : 'n-bg-palette-neutral-bg-strong n-text-palette-neutral-text-default'
                  }
                `}>
                  {provider?.name?.charAt(0) || config.provider.charAt(0).toUpperCase()}
                </div>

                {/* Config info */}
                <div>
                  <div className='flex items-center gap-2'>
                    <Typography variant='body-medium' className='font-semibold'>
                      {config.name}
                    </Typography>
                    {isSelected && (
                      <span className='flex items-center gap-1 px-2 py-0.5 rounded-full text-xs n-bg-palette-primary-bg-selected n-text-palette-primary-text'>
                        <CheckCircleIconOutline className='n-size-token-3' />
                        当前使用
                      </span>
                    )}
                  </div>
                  <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                    {provider?.name || config.provider} · {config.model}
                  </Typography>
                  {config.maxTokens && (
                    <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                      Max Tokens: {config.maxTokens}
                    </Typography>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className='flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity'>
                <Button
                  fill='text'
                  size='small'
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm('确定要删除这个配置吗？')) {
                      deleteConfig(config.id);
                    }
                  }}
                >
                  <TrashIconOutline className='n-size-token-4' />
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}