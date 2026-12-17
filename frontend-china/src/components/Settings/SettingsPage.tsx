import { useState } from 'react';
import { Button, Typography } from '@neo4j-ndl/react';
import { LLMConfigList } from './LLMConfigList';
import { LLMConfigWizard } from './LLMConfigWizard';

export function SettingsPage() {
  const [isWizardOpen, setIsWizardOpen] = useState(false);

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <Typography variant="h1">设置</Typography>
      </div>

      <div className="space-y-8">
        {/* LLM 配置区域 */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <Typography variant="h2">大模型配置</Typography>
            <Button fill="filled" onClick={() => setIsWizardOpen(true)}>
              添加模型
            </Button>
          </div>
          <LLMConfigList />
        </section>

        {/* Embedding 配置区域（后续任务实现） */}
        <section>
          <Typography variant="h2" className="mb-4">
            Embedding 模型配置
          </Typography>
          <div className="p-4 text-center text-gray-500 border rounded-lg">
            Embedding 配置功能开发中...
          </div>
        </section>

        {/* 导入导出区域（后续任务实现） */}
        <section>
          <Typography variant="h2" className="mb-4">
            配置导入导出
          </Typography>
          <div className="p-4 text-center text-gray-500 border rounded-lg">
            导入导出功能开发中...
          </div>
        </section>
      </div>

      <LLMConfigWizard isOpen={isWizardOpen} onClose={() => setIsWizardOpen(false)} />
    </div>
  );
}