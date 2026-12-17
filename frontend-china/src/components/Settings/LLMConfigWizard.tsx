import { useState } from 'react';
import {
  Dialog,
  Button,
  TextInput,
  Select,
  Typography,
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

  const provider = getProviderById(selectedProvider);

  const handleClose = () => {
    onClose();
    // Reset form state after close
    setStep(1);
    setSelectedProvider('');
    setFormData({ name: '', model: '', baseUrl: '', apiKey: '', maxTokens: 8192 });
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
    <Dialog isOpen={isOpen} onClose={handleClose} size="medium">
      <Dialog.Header>添加大模型配置</Dialog.Header>
      <Dialog.Content>
        {step === 1 && (
          <div className="space-y-2">
            <Typography variant="body-medium" className="mb-4">
              选择模型厂商：
            </Typography>
            {LLM_PROVIDER_PRESETS.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-lg border border-gray-200 cursor-pointer hover:border-blue-500 hover:bg-blue-50"
                onClick={() => handleProviderSelect(p.id)}
              >
                <div className="font-medium">{p.name}</div>
                {p.recommendedModels.length > 0 && (
                  <div className="text-sm text-gray-500">
                    推荐: {p.recommendedModels.slice(0, 3).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <Typography variant="body-medium">
              配置 {provider?.name}
            </Typography>

            <TextInput
              label="配置名称"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              htmlAttributes={{
                placeholder: '我的通义',
              }}
            />

            <TextInput
              label="API Base URL"
              value={formData.baseUrl}
              onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
              htmlAttributes={{
                placeholder: 'https://api.example.com/v1',
              }}
            />

            {provider && provider.recommendedModels.length > 0 ? (
              <Select
                type="select"
                label="模型名称"
                selectProps={{
                  onChange: (newValue) =>
                    newValue && setFormData((prev) => ({ ...prev, model: newValue.value })),
                  options: provider.recommendedModels.map((m) => ({ label: m, value: m })),
                  value: { label: formData.model, value: formData.model },
                }}
              />
            ) : (
              <TextInput
                label="模型名称"
                value={formData.model}
                onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                htmlAttributes={{
                  placeholder: 'model-name',
                }}
              />
            )}

            <TextInput
              label="API Key"
              value={formData.apiKey}
              onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
              htmlAttributes={{
                type: 'password',
                placeholder: 'sk-...',
              }}
            />

            <div className="flex justify-between pt-4">
              <Button fill="outlined" onClick={() => setStep(1)}>
                上一步
              </Button>
              <Button
                fill="filled"
                onClick={handleSubmit}
                isDisabled={!isFormValid}
              >
                完成
              </Button>
            </div>
          </div>
        )}
      </Dialog.Content>
    </Dialog>
  );
}