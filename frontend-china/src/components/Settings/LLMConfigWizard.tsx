import { useState } from 'react';
import {
  Dialog,
  Button,
  TextInput,
  Select,
  Typography,
} from '@neo4j-ndl/react';
import { ArrowLeftIconOutline } from '@neo4j-ndl/react/icons';
import { useLLMConfig } from '../../context/LLMConfigContext';
import { LLM_PROVIDER_PRESETS, getProviderById } from '../../utils/llmProviderPresets';

interface LLMConfigWizardProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LLMConfigWizard({ isOpen, onClose }: LLMConfigWizardProps) {
  const { addConfig } = useLLMConfig();
  const [step, setStep] = useState(1);
  const [selectedProvider, setSelectedProvider] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    model: '',
    baseUrl: '',
    apiKey: '',
    maxTokens: 8192,
  });
  const [showAdvanced, setShowAdvanced] = useState(false);

  const provider = getProviderById(selectedProvider);

  const handleClose = () => {
    onClose();
    setStep(1);
    setSelectedProvider('');
    setFormData({ name: '', model: '', baseUrl: '', apiKey: '', maxTokens: 8192 });
    setShowAdvanced(false);
  };

  const handleProviderSelect = (providerId: string) => {
    setSelectedProvider(providerId);
    const p = getProviderById(providerId);
    setFormData((prev) => ({
      ...prev,
      baseUrl: p?.baseUrl || '',
      model: p?.recommendedModels[0] || '',
      name: p?.name || '',
    }));
    setStep(2);
  };

  const handleSubmit = () => {
    addConfig({
      name: formData.name,
      provider: selectedProvider,
      model: formData.model,
      baseUrl: formData.baseUrl,
      apiKey: formData.apiKey,
      maxTokens: formData.maxTokens,
    });
    handleClose();
  };

  const isFormValid =
    !!formData.name && !!formData.baseUrl && !!formData.model && !!formData.apiKey;

  return (
    <Dialog isOpen={isOpen} onClose={handleClose} size='medium'>
      <Dialog.Header>
        <div className='flex items-center gap-2'>
          {step === 2 && (
            <button
              onClick={() => setStep(1)}
              className='p-1 rounded n-text-palette-neutral-text-default hover:n-bg-palette-neutral-bg-strong transition-colors'
            >
              <ArrowLeftIconOutline />
            </button>
          )}
          <span>{step === 1 ? '添加大模型配置' : provider?.name}</span>
        </div>
      </Dialog.Header>
      <Dialog.Content className='n-flex n-flex-col n-gap-token-4'>
        {step === 1 && (
          <>
            <Typography variant='body-medium' className='n-text-palette-neutral-text-weak'>
              选择模型厂商，系统将预填推荐配置
            </Typography>
            <div className='grid grid-cols-2 gap-3'>
              {LLM_PROVIDER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => handleProviderSelect(p.id)}
                  className='p-3 text-left rounded-lg border n-border-palette-neutral-border-weak hover:n-border-palette-primary-border-strong hover:n-bg-palette-primary-bg-weak transition-colors group'
                >
                  <div className='flex items-center gap-2.5 mb-1.5'>
                    <div className='w-8 h-8 rounded n-bg-palette-neutral-bg-strong flex items-center justify-center group-hover:n-bg-palette-primary-bg-strong group-hover:n-text-palette-primary-text-inverse transition-colors'>
                      <Typography variant='body-small' className='font-semibold'>
                        {p.name.charAt(0)}
                      </Typography>
                    </div>
                    <Typography variant='body-medium' className='font-medium'>
                      {p.name}
                    </Typography>
                  </div>
                  {p.recommendedModels.length > 0 && (
                    <Typography variant='body-small' className='n-text-palette-neutral-text-weak truncate'>
                      {p.recommendedModels.slice(0, 2).join(', ')}
                    </Typography>
                  )}
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <TextInput
              label='配置名称'
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              isFluid
              htmlAttributes={{
                placeholder: '例如：我的通义千问',
              }}
            />

            <TextInput
              label='API Base URL'
              value={formData.baseUrl}
              onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
              isFluid
              htmlAttributes={{
                placeholder: 'https://api.example.com/v1',
              }}
            />

            {provider && provider.recommendedModels.length > 0 ? (
              <Select
                type='select'
                label='模型名称'
                isFluid
                selectProps={{
                  onChange: (newValue) =>
                    newValue && setFormData((prev) => ({ ...prev, model: newValue.value })),
                  options: provider.recommendedModels.map((m) => ({ label: m, value: m })),
                  value: { label: formData.model, value: formData.model },
                }}
              />
            ) : (
              <TextInput
                label='模型名称'
                value={formData.model}
                onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                isFluid
                htmlAttributes={{
                  placeholder: 'model-name',
                }}
              />
            )}

            <TextInput
              label='API Key'
              value={formData.apiKey}
              onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
              isFluid
              htmlAttributes={{
                type: 'password',
                placeholder: 'sk-...',
              }}
            />

            {/* Advanced options toggle */}
            <button
              type='button'
              onClick={() => setShowAdvanced(!showAdvanced)}
              className='flex items-center gap-1.5 text-sm n-text-palette-neutral-text-weak hover:n-text-palette-neutral-text-default transition-colors'
            >
              <span className={`transition-transform inline-block ${showAdvanced ? 'rotate-90' : ''}`}>
                ›
              </span>
              高级选项
            </button>

            {showAdvanced && (
              <div className='p-4 rounded-lg n-bg-palette-neutral-bg-weak'>
                <TextInput
                  label='Max Tokens'
                  value={String(formData.maxTokens)}
                  onChange={(e) => setFormData({ ...formData, maxTokens: parseInt(e.target.value) || 8192 })}
                  isFluid
                  htmlAttributes={{
                    type: 'number',
                    min: '1',
                    max: '128000',
                  }}
                />
                <Typography variant='body-small' className='n-text-palette-neutral-text-weak mt-2'>
                  模型单次响应的最大 token 数
                </Typography>
              </div>
            )}

            <div className='flex justify-end gap-3 pt-4'>
              <Button fill='outlined' onClick={() => setStep(1)}>
                上一步
              </Button>
              <Button
                fill='filled'
                onClick={handleSubmit}
                isDisabled={!isFormValid}
              >
                完成配置
              </Button>
            </div>
          </>
        )}
      </Dialog.Content>
    </Dialog>
  );
}