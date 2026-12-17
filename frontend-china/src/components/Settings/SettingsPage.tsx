import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LLMConfigList } from './LLMConfigList';
import { LLMConfigWizard } from './LLMConfigWizard';

export function SettingsPage() {
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <div className='min-h-screen bg-gray-50 dark:bg-gray-900'>
      {/* Header */}
      <div className='sticky top-0 z-10 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700'>
        <div className='max-w-2xl mx-auto px-6 py-4 flex items-center gap-4'>
          <button
            onClick={() => navigate(-1)}
            className='p-2 -ml-2 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 transition-colors'
          >
            <svg width='20' height='20' viewBox='0 0 20 20' fill='none'>
              <path d='M12.5 15L7.5 10L12.5 5' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
            </svg>
          </button>
          <h1 className='text-[17px] font-semibold text-gray-900 dark:text-gray-100'>设置</h1>
        </div>
      </div>

      {/* Content */}
      <div className='max-w-2xl mx-auto px-6 py-8 space-y-10'>
        {/* LLM 配置区域 */}
        <section>
          <div className='flex items-center justify-between mb-4'>
            <div>
              <h2 className='text-[15px] font-semibold text-gray-900 dark:text-gray-100'>大模型配置</h2>
              <p className='text-[13px] text-gray-500 dark:text-gray-400 mt-0.5'>
                配置 AI 模型 API，用于文档处理和智能问答
              </p>
            </div>
            <button
              onClick={() => setIsWizardOpen(true)}
              className='px-4 py-2 text-[13px] font-medium text-white bg-gray-900 hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-200 rounded-lg transition-colors'
            >
              添加模型
            </button>
          </div>
          <LLMConfigList />
        </section>

        {/* 分隔线 */}
        <div className='border-t border-gray-200 dark:border-gray-700' />

        {/* Embedding 配置区域 */}
        <section>
          <div className='mb-4'>
            <h2 className='text-[15px] font-semibold text-gray-900 dark:text-gray-100'>Embedding 模型</h2>
            <p className='text-[13px] text-gray-500 dark:text-gray-400 mt-0.5'>
              配置向量嵌入模型，用于语义搜索
            </p>
          </div>
          <div className='p-8 text-center bg-gray-100 dark:bg-gray-800/50 rounded-xl border border-dashed border-gray-300 dark:border-gray-600'>
            <p className='text-[13px] text-gray-500 dark:text-gray-400'>
              Embedding 配置功能开发中...
            </p>
          </div>
        </section>

        {/* 分隔线 */}
        <div className='border-t border-gray-200 dark:border-gray-700' />

        {/* 导入导出区域 */}
        <section>
          <div className='mb-4'>
            <h2 className='text-[15px] font-semibold text-gray-900 dark:text-gray-100'>配置导入导出</h2>
            <p className='text-[13px] text-gray-500 dark:text-gray-400 mt-0.5'>
              导出当前配置或从文件导入
            </p>
          </div>
          <div className='p-8 text-center bg-gray-100 dark:bg-gray-800/50 rounded-xl border border-dashed border-gray-300 dark:border-gray-600'>
            <p className='text-[13px] text-gray-500 dark:text-gray-400'>
              导入导出功能开发中...
            </p>
          </div>
        </section>
      </div>

      <LLMConfigWizard isOpen={isWizardOpen} onClose={() => setIsWizardOpen(false)} />
    </div>
  );
}