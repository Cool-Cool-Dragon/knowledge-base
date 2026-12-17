import { useState } from 'react';
import { Button, Typography, IconButton } from '@neo4j-ndl/react';
import { PlusIconOutline, CubeTransparentIconOutline } from '@neo4j-ndl/react/icons';
import { LLMConfigList } from './LLMConfigList';
import { LLMConfigWizard } from './LLMConfigWizard';
import { useNavigate } from 'react-router-dom';

export function SettingsPage() {
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <div className='n-bg-palette-neutral-bg-default min-h-screen'>
      {/* Header */}
      <div className='n-bg-palette-neutral-bg-weak px-6 py-4 flex items-center justify-between border-b n-border-palette-neutral-border-weak'>
        <div className='flex items-center gap-4'>
          <IconButton ariaLabel='back' isClean onClick={() => navigate(-1)}>
            <svg width='20' height='20' viewBox='0 0 20 20' fill='none'>
              <path d='M12.5 15L7.5 10L12.5 5' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
            </svg>
          </IconButton>
          <Typography variant='h2'>设置</Typography>
        </div>
      </div>

      {/* Content */}
      <div className='p-6 max-w-3xl mx-auto space-y-8'>
        {/* LLM 配置区域 */}
        <section className='n-bg-palette-neutral-bg-weak rounded-xl p-6'>
          <div className='flex items-center justify-between mb-6'>
            <div className='flex items-center gap-3'>
              <div className='w-10 h-10 rounded-lg n-bg-palette-primary-bg-weak flex items-center justify-center'>
                <CubeTransparentIconOutline className='n-text-palette-primary-text n-size-token-6' />
              </div>
              <div>
                <Typography variant='h3'>大模型配置</Typography>
                <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                  配置 AI 模型 API，用于文档处理和智能问答
                </Typography>
              </div>
            </div>
            <Button fill='filled' onClick={() => setIsWizardOpen(true)}>
              <span className='flex items-center gap-2'>
                <PlusIconOutline className='n-size-token-4' />
                添加模型
              </span>
            </Button>
          </div>
          <LLMConfigList />
        </section>

        {/* Embedding 配置区域 */}
        <section className='n-bg-palette-neutral-bg-weak rounded-xl p-6'>
          <div className='flex items-center gap-3 mb-4'>
            <div className='w-10 h-10 rounded-lg n-bg-palette-neutral-bg-strong flex items-center justify-center'>
              <svg width='20' height='20' viewBox='0 0 20 20' fill='none' className='n-text-palette-neutral-text-default'>
                <circle cx='10' cy='10' r='7' stroke='currentColor' strokeWidth='1.5'/>
                <circle cx='10' cy='10' r='3' stroke='currentColor' strokeWidth='1.5'/>
              </svg>
            </div>
            <div>
              <Typography variant='h3'>Embedding 模型</Typography>
              <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                配置向量嵌入模型，用于语义搜索
              </Typography>
            </div>
          </div>
          <div className='p-6 text-center n-bg-palette-neutral-bg-weak rounded-lg border border-dashed n-border-palette-neutral-border-weak'>
            <Typography variant='body-medium' className='n-text-palette-neutral-text-weak'>
              Embedding 配置功能开发中...
            </Typography>
          </div>
        </section>

        {/* 导入导出区域 */}
        <section className='n-bg-palette-neutral-bg-weak rounded-xl p-6'>
          <div className='flex items-center gap-3 mb-4'>
            <div className='w-10 h-10 rounded-lg n-bg-palette-neutral-bg-strong flex items-center justify-center'>
              <svg width='20' height='20' viewBox='0 0 20 20' fill='none' className='n-text-palette-neutral-text-default'>
                <path d='M6 10L10 6L14 10M10 6V14' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
              </svg>
            </div>
            <div>
              <Typography variant='h3'>配置导入导出</Typography>
              <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                导出当前配置或从文件导入
              </Typography>
            </div>
          </div>
          <div className='p-6 text-center n-bg-palette-neutral-bg-weak rounded-lg border border-dashed n-border-palette-neutral-border-weak'>
            <Typography variant='body-medium' className='n-text-palette-neutral-text-weak'>
              导入导出功能开发中...
            </Typography>
          </div>
        </section>
      </div>

      <LLMConfigWizard isOpen={isWizardOpen} onClose={() => setIsWizardOpen(false)} />
    </div>
  );
}