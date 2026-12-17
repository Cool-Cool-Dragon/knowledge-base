import { useLLMConfig } from '../../context/LLMConfigContext';
import { getProviderById } from '../../utils/llmProviderPresets';

export function LLMConfigList() {
  const { configs, selectedConfig, selectConfig, deleteConfig } = useLLMConfig();

  if (configs.length === 0) {
    return (
      <div className='py-12 text-center'>
        <div className='w-12 h-12 mx-auto mb-3 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center'>
          <svg width='20' height='20' viewBox='0 0 20 20' fill='none' className='text-gray-400'>
            <path d='M10 6V14M6 10H14' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
          </svg>
        </div>
        <p className='text-[13px] text-gray-500 dark:text-gray-400'>
          暂无配置，点击上方按钮添加
        </p>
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
              group relative flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all
              ${isSelected
                ? 'bg-blue-50 dark:bg-blue-900/20 ring-1 ring-blue-500 dark:ring-blue-400'
                : 'bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-750 border border-gray-200 dark:border-gray-700'
              }
            `}
          >
            {/* Provider avatar */}
            <div className={`
              w-10 h-10 rounded-lg flex items-center justify-center text-[13px] font-semibold shrink-0
              ${isSelected
                ? 'bg-blue-500 text-white'
                : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
              }
            `}>
              {provider?.name?.charAt(0) || config.provider.charAt(0).toUpperCase()}
            </div>

            {/* Config info */}
            <div className='flex-1 min-w-0'>
              <div className='flex items-center gap-2'>
                <span className='text-[14px] font-medium text-gray-900 dark:text-gray-100 truncate'>
                  {config.name}
                </span>
                {isSelected && (
                  <span className='shrink-0 px-2 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 bg-blue-100 dark:bg-blue-900/40 rounded-full'>
                    使用中
                  </span>
                )}
              </div>
              <p className='text-[12px] text-gray-500 dark:text-gray-400 truncate'>
                {provider?.name || config.provider} · {config.model}
              </p>
            </div>

            {/* Delete button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (confirm('确定要删除这个配置吗？')) {
                  deleteConfig(config.id);
                }
              }}
              className='opacity-0 group-hover:opacity-100 p-2 -mr-1 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all'
            >
              <svg width='16' height='16' viewBox='0 0 16 16' fill='none'>
                <path d='M5.5 6.5V12M8 6.5V12M10.5 6.5V12M3 4.5H13M6 4.5V3.5C6 3.22386 6.22386 3 6.5 3H9.5C9.77614 3 10 3.22386 10 3.5V4.5M12 4.5V12.5C12 12.7761 11.7761 13 11.5 13H4.5C4.22386 13 4 12.7761 4 12.5V4.5H12Z' stroke='currentColor' strokeWidth='1.2' strokeLinecap='round' strokeLinejoin='round'/>
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}