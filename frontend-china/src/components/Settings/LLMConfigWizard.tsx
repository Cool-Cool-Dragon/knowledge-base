import { useState } from 'react';
import {
  Dialog,
  Button,
  TextInput,
  Select,
  Typography,
  IconButton,
} from '@neo4j-ndl/react';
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
        <div className='flex items-center gap-3'>
          {step === 2 && (
            <IconButton ariaLabel='back' isClean onClick={() => setStep(1)}>
              <svg width='20' height='20' viewBox='0 0 20 20' fill='none'>
                <path d='M12.5 15L7.5 10L12.5 5' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
              </svg>
            </IconButton>
          )}
          <Typography variant='h3'>
            {step === 1 ? '添加大模型配置' : `配置 ${provider?.name || ''}`}
          </Typography>
        </div>
      </Dialog.Header>
      <Dialog.Content>
        {step === 1 && (
          <div className='space-y-3'>
            <Typography variant='body-medium' className='n-text-palette-neutral-text-weak mb-4'>
              选择模型厂商，系统将预填推荐配置
            </Typography>
            <div className='grid grid-cols-2 gap-3'>
              {LLM_PROVIDER_PRESETS.map((p) => (
                <div
                  key={p.id}
                  className='p-4 rounded-lg border-2 n-border-palette-neutral-border-weak cursor-pointer transition-all duration-200 hover:n-border-palette-primary-border-strong hover:n-bg-palette-primary-bg-weak group'
                  onClick={() => handleProviderSelect(p.id)}
                >
                  <div className='flex items-center gap-3 mb-2'>
                    <div className='w-10 h-10 rounded-lg n-bg-palette-neutral-bg-strong flex items-center justify-center text-sm font-bold n-text-palette-neutral-text-default group-hover:n-bg-palette-primary-bg-strong group-hover:n-text-palette-primary-text-inverse transition-colors'>
                      {p.name.charAt(0)}
                    </div>
                    <Typography variant='body-medium' className='font-semibold'>
                      {p.name}
                    </Typography>
                  </div>
                  {p.recommendedModels.length > 0 && (
                    <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                      {p.recommendedModels.slice(0, 3).join(', ')}
                    </Typography>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className='space-y-5'>
            <TextInput
              label='配置名称'
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              htmlAttributes={{
                placeholder: '例如：我的通义千问',
              }}
            />

            <TextInput
              label='API Base URL'
              value={formData.baseUrl}
              onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
              htmlAttributes={{
                placeholder: 'https://api.example.com/v1',
              }}
            />

            {provider && provider.recommendedModels.length > 0 ? (
              <Select
                type='select'
                label='模型名称'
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
                htmlAttributes={{
                  placeholder: 'model-name',
                }}
              />
            )}

            <TextInput
              label='API Key'
              value={formData.apiKey}
              onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
              htmlAttributes={{
                type: 'password',
                placeholder: 'sk-...',
              }}
            />

            {/* Advanced options toggle */}
            <button
              type='button'
              className='flex items-center gap-2 text-sm n-text-palette-neutral-text-weak hover:n-text-palette-neutral-text-default transition-colors'
              onClick={() => setShowAdvanced(!showAdvanced)}
            >
              <svg
                width='16'
                height='16'
                viewBox='0 0 16 16'
                fill='none'
                className={`transition-transform ${showAdvanced ? 'rotate-90' : ''}`}
              >
                <path d='M6 4L10 8L6 12' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
              </svg>
              高级选项
            </button>

            {showAdvanced && (
              <div className='p-4 rounded-lg n-bg-palette-neutral-bg-weak space-y-4'>
                <TextInput
                  label='Max Tokens'
                  value={String(formData.maxTokens)}
                  onChange={(e) => setFormData({ ...formData, maxTokens: parseInt(e.target.value) || 8192 })}
                  htmlAttributes={{
                    type: 'number',
                    min: '1',
                    max: '128000',
                  }}
                />
                <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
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
          </div>
        )}
      </Dialog.Content>
    </Dialog>
  );
}