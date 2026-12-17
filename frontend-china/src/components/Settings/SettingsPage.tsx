import { useState } from 'react';
import { Typography, Button } from '@neo4j-ndl/react';
import { ArrowLeftIconOutline, PlusIconOutline } from '@neo4j-ndl/react/icons';
import { useNavigate } from 'react-router-dom';
import { LLMConfigList } from './LLMConfigList';
import { LLMConfigWizard } from './LLMConfigWizard';

export function SettingsPage() {
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <div className='n-bg-palette-neutral-bg-default min-h-full'>
      {/* Header */}
      <div className='n-bg-palette-neutral-bg-weak px-4 py-3 flex items-center gap-3 border-b n-border-palette-neutral-border-weak'>
        <button
          onClick={() => navigate(-1)}
          className='p-1.5 rounded n-text-palette-neutral-text-default hover:n-bg-palette-neutral-bg-strong transition-colors'
        >
          <ArrowLeftIconOutline />
        </button>
        <Typography variant='h4'>设置</Typography>
      </div>

      {/* Content */}
      <div className='p-6 max-w-2xl mx-auto'>
        {/* LLM 配置区域 */}
        <div className='mb-8'>
          <div className='flex items-center justify-between mb-4'>
            <div>
              <Typography variant='h5'>大模型配置</Typography>
              <Typography variant='body-small' className='n-text-palette-neutral-text-weak mt-1'>
                配置 AI 模型 API，用于文档处理和智能问答
              </Typography>
            </div>
            <Button fill='filled' size='small' onClick={() => setIsWizardOpen(true)}>
              <span className='flex items-center gap-1.5'>
                <PlusIconOutline />
                添加模型
              </span>
            </Button>
          </div>
          <LLMConfigList />
        </div>

        {/* Embedding 配置区域 */}
        <div className='mb-8'>
          <Typography variant='h5' className='mb-1'>
            Embedding 模型
          </Typography>
          <Typography variant='body-small' className='n-text-palette-neutral-text-weak mb-4'>
            配置向量嵌入模型，用于语义搜索
          </Typography>
          <div className='p-6 text-center n-bg-palette-neutral-bg-weak rounded-lg'>
            <Typography variant='body-medium' className='n-text-palette-neutral-text-weak'>
              Embedding 配置功能开发中...
            </Typography>
          </div>
        </div>

        {/* 导入导出区域 */}
        <div>
          <Typography variant='h5' className='mb-1'>
            配置导入导出
          </Typography>
          <Typography variant='body-small' className='n-text-palette-neutral-text-weak mb-4'>
            导出当前配置或从文件导入
          </Typography>
          <div className='p-6 text-center n-bg-palette-neutral-bg-weak rounded-lg'>
            <Typography variant='body-medium' className='n-text-palette-neutral-text-weak'>
              导入导出功能开发中...
            </Typography>
          </div>
        </div>
      </div>

      <LLMConfigWizard isOpen={isWizardOpen} onClose={() => setIsWizardOpen(false)} />
    </div>
  );
}