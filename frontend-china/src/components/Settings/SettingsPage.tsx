import { useState } from 'react';
import { Dialog, Typography, Button } from '@neo4j-ndl/react';
import { LLMConfigList } from './LLMConfigList';
import { LLMConfigWizard } from './LLMConfigWizard';
import { EmbeddingConfigPanel } from './EmbeddingConfigPanel';
import { ConfigTransfer } from './ConfigTransfer';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [isWizardOpen, setIsWizardOpen] = useState(false);

  return (
    <>
      <Dialog isOpen={isOpen} onClose={onClose} size='medium'>
        <Dialog.Header>设置</Dialog.Header>
        <Dialog.Content className='n-flex n-flex-col n-gap-token-6'>
          {/* LLM 配置 */}
          <div>
            <div className='flex items-center justify-between mb-3'>
              <div>
                <Typography variant='h6'>大模型配置</Typography>
                <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                  配置 AI 模型 API，用于文档处理和智能问答
                </Typography>
              </div>
              <Button fill='outlined' size='small' onClick={() => setIsWizardOpen(true)}>
                + 添加模型
              </Button>
            </div>
            <LLMConfigList />
          </div>

          {/* 分隔线 */}
          <hr className='n-border-palette-neutral-border-weak' />

          {/* Embedding */}
          <div>
            <Typography variant='h6' className='mb-3'>
              Embedding 模型
            </Typography>
            <EmbeddingConfigPanel />
          </div>

          {/* 分隔线 */}
          <hr className='n-border-palette-neutral-border-weak' />

          {/* 导入导出 */}
          <div>
            <Typography variant='h6' className='mb-3'>
              配置导入导出
            </Typography>
            <ConfigTransfer />
          </div>
        </Dialog.Content>
      </Dialog>

      <LLMConfigWizard isOpen={isWizardOpen} onClose={() => setIsWizardOpen(false)} />
    </>
  );
}