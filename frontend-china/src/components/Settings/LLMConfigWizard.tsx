import { useState } from 'react';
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

  if (!isOpen) return null;

  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center'>
      {/* Backdrop */}
      <div
        className='absolute inset-0 bg-black/50 backdrop-blur-sm'
        onClick={handleClose}
      />

      {/* Modal */}
      <div className='relative w-full max-w-md mx-4 bg-white dark:bg-gray-800 rounded-2xl shadow-xl overflow-hidden'>
        {/* Header */}
        <div className='flex items-center gap-3 px-5 py-4 border-b border-gray-200 dark:border-gray-700'>
          {step === 2 && (
            <button
              onClick={() => setStep(1)}
              className='p-1.5 -ml-1.5 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 transition-colors'
            >
              <svg width='18' height='18' viewBox='0 0 18 18' fill='none'>
                <path d='M11 13L7 9L11 5' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
              </svg>
            </button>
          )}
          <h2 className='text-[15px] font-semibold text-gray-900 dark:text-gray-100'>
            {step === 1 ? '添加大模型配置' : provider?.name}
          </h2>
        </div>

        {/* Content */}
        <div className='p-5'>
          {step === 1 && (
            <div className='space-y-4'>
              <p className='text-[13px] text-gray-500 dark:text-gray-400'>
                选择模型厂商，系统将预填推荐配置
              </p>
              <div className='grid grid-cols-2 gap-2.5'>
                {LLM_PROVIDER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => handleProviderSelect(p.id)}
                    className='p-3 text-left rounded-xl border border-gray-200 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all group'
                  >
                    <div className='flex items-center gap-2.5 mb-1.5'>
                      <div className='w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center text-[12px] font-semibold text-gray-600 dark:text-gray-300 group-hover:bg-blue-500 group-hover:text-white transition-colors'>
                        {p.name.charAt(0)}
                      </div>
                      <span className='text-[13px] font-medium text-gray-900 dark:text-gray-100'>
                        {p.name}
                      </span>
                    </div>
                    {p.recommendedModels.length > 0 && (
                      <p className='text-[11px] text-gray-400 dark:text-gray-500 truncate'>
                        {p.recommendedModels.slice(0, 2).join(', ')}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className='space-y-4'>
              {/* Config name */}
              <div>
                <label className='block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-1.5'>
                  配置名称
                </label>
                <input
                  type='text'
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder='例如：我的通义千问'
                  className='w-full px-3 py-2 text-[13px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                />
              </div>

              {/* Base URL */}
              <div>
                <label className='block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-1.5'>
                  API Base URL
                </label>
                <input
                  type='text'
                  value={formData.baseUrl}
                  onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
                  placeholder='https://api.example.com/v1'
                  className='w-full px-3 py-2 text-[13px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                />
              </div>

              {/* Model */}
              <div>
                <label className='block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-1.5'>
                  模型名称
                </label>
                {provider && provider.recommendedModels.length > 0 ? (
                  <select
                    value={formData.model}
                    onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    className='w-full px-3 py-2 text-[13px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                  >
                    {provider.recommendedModels.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type='text'
                    value={formData.model}
                    onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    placeholder='model-name'
                    className='w-full px-3 py-2 text-[13px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                  />
                )}
              </div>

              {/* API Key */}
              <div>
                <label className='block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-1.5'>
                  API Key
                </label>
                <input
                  type='password'
                  value={formData.apiKey}
                  onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
                  placeholder='sk-...'
                  className='w-full px-3 py-2 text-[13px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                />
              </div>

              {/* Advanced toggle */}
              <button
                type='button'
                onClick={() => setShowAdvanced(!showAdvanced)}
                className='flex items-center gap-1.5 text-[12px] text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors'
              >
                <svg
                  width='14'
                  height='14'
                  viewBox='0 0 14 14'
                  fill='none'
                  className={`transition-transform ${showAdvanced ? 'rotate-90' : ''}`}
                >
                  <path d='M5 3L9 7L5 11' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                </svg>
                高级选项
              </button>

              {showAdvanced && (
                <div className='p-3 rounded-lg bg-gray-50 dark:bg-gray-700/50'>
                  <label className='block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-1.5'>
                    Max Tokens
                  </label>
                  <input
                    type='number'
                    value={formData.maxTokens}
                    onChange={(e) => setFormData({ ...formData, maxTokens: parseInt(e.target.value) || 8192 })}
                    min={1}
                    max={128000}
                    className='w-full px-3 py-2 text-[13px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'
                  />
                  <p className='text-[11px] text-gray-400 mt-1.5'>
                    模型单次响应的最大 token 数
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className='flex gap-3 pt-2'>
                <button
                  onClick={() => setStep(1)}
                  className='flex-1 px-4 py-2.5 text-[13px] font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors'
                >
                  上一步
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={!isFormValid}
                  className='flex-1 px-4 py-2.5 text-[13px] font-medium text-white bg-gray-900 hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
                >
                  完成配置
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}