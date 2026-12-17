import { useState, useEffect } from 'react';
import { Typography, Button, TextInput, Select, Banner } from '@neo4j-ndl/react';
import { embeddingModels, EmbeddingModelOption } from '../../utils/Constants';
import { getEmbeddingConfig, setEmbeddingConfig } from '../../utils/EmbeddingConfigUtils';

const EMBEDDING_PROVIDERS = [
  { id: 'sentence-transformer', name: '本地模型 (Sentence Transformer)' },
  { id: 'qwen', name: '通义千问 Embedding' },
  { id: 'openai', name: 'OpenAI Embedding' },
  { id: 'tencent', name: '腾讯混元 Embedding' },
  { id: 'custom', name: '自定义' },
];

export function EmbeddingConfigPanel() {
  const [current, setCurrent] = useState(getEmbeddingConfig());
  const [isEditing, setIsEditing] = useState(false);
  const [provider, setProvider] = useState('');
  const [model, setModel] = useState('');
  const [dimension, setDimension] = useState(384);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [warning, setWarning] = useState('');

  useEffect(() => {
    setCurrent(getEmbeddingConfig());
  }, []);

  const handleStartEdit = () => {
    const cfg = getEmbeddingConfig();
    setProvider(cfg.provider);
    setModel(cfg.model);
    setDimension(cfg.dimension);
    setApiKey('');
    setBaseUrl('');
    setWarning('');
    setIsEditing(true);
  };

  const handleProviderChange = (value: string) => {
    setProvider(value);
    setModel('');
    setWarning('');

    if (value === 'sentence-transformer') {
      const presets = embeddingModels.filter((m) => m.provider === 'sentence-transformer');
      if (presets.length > 0) {
        setModel(presets[0].model);
        setDimension(presets[0].dimension);
      }
    } else if (value === 'qwen') {
      setModel('text-embedding-v3');
      setDimension(1024);
    } else if (value === 'openai') {
      setModel('text-embedding-3-small');
      setDimension(1536);
    } else if (value === 'tencent') {
      setModel('huanxing-emb-2024-07-31');
      setDimension(1024);
    }
  };

  const handlePresetSelect = (preset: EmbeddingModelOption) => {
    setModel(preset.model);
    setDimension(preset.dimension);
  };

  const handleSave = () => {
    if (!provider || !model || !dimension) return;

    setEmbeddingConfig({
      provider,
      model,
      dimension,
      db_vector_dimension: dimension,
    });

    if (provider === 'qwen' || provider === 'openai' || provider === 'custom') {
      const embConfig = getEmbeddingConfig() as any;
      embConfig.apiKey = apiKey;
      embConfig.baseUrl = baseUrl;
      localStorage.setItem('embeddingConfig', JSON.stringify(embConfig));
    }

    setCurrent(getEmbeddingConfig());
    setIsEditing(false);
  };

  const canSave = provider && model && dimension > 0;

  return (
    <div>
      {/* 当前配置展示 */}
      {!isEditing && (
        <div className='flex items-center justify-between'>
          <div>
            <Typography variant='body-medium' className='font-medium'>
              {current.model}
            </Typography>
            <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
              {current.provider} · {current.dimension} 维
            </Typography>
          </div>
          <Button fill='outlined' size='small' onClick={handleStartEdit}>
            修改
          </Button>
        </div>
      )}

      {/* 编辑模式 */}
      {isEditing && (
        <div className='n-flex n-flex-col n-gap-token-4'>
          {warning && (
            <Banner type='warning' usage='inline'>
              {warning}
            </Banner>
          )}

          <Select
            type='select'
            label='Embedding 厂商'
            isFluid
            selectProps={{
              onChange: (newValue) => handleProviderChange(newValue?.value || ''),
              options: EMBEDDING_PROVIDERS.map((p) => ({ label: p.name, value: p.id })),
              value: { label: EMBEDDING_PROVIDERS.find((p) => p.id === provider)?.name || '', value: provider },
            }}
          />

          {/* sentence-transformer 预设列表 */}
          {provider === 'sentence-transformer' && (
            <Select
              type='select'
              label='模型'
              isFluid
              selectProps={{
                onChange: (newValue) => {
                  const preset = embeddingModels.find((m) => m.value === newValue?.value);
                  if (preset) handlePresetSelect(preset);
                },
                options: embeddingModels
                  .filter((m) => m.provider === 'sentence-transformer')
                  .map((m) => ({ label: m.model, value: m.value })),
                value: { label: model, value: embeddingModels.find((m) => m.model === model)?.value || '' },
              }}
            />
          )}

          {/* 其他厂商直接输入 */}
          {provider !== 'sentence-transformer' && (
            <TextInput
              label='模型名称'
              value={model}
              onChange={(e) => setModel(e.target.value)}
              isFluid
              htmlAttributes={{ placeholder: 'model-name' }}
            />
          )}

          {/* 需要 API Key 的厂商 */}
          {(provider === 'qwen' || provider === 'openai' || provider === 'custom') && (
            <>
              <TextInput
                label='API Key'
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                isFluid
                htmlAttributes={{ type: 'password', placeholder: 'sk-...' }}
              />
              <TextInput
                label='Base URL（可选）'
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                isFluid
                htmlAttributes={{ placeholder: 'https://...' }}
              />
            </>
          )}

          <TextInput
            label='向量维度'
            value={String(dimension)}
            onChange={(e) => setDimension(parseInt(e.target.value) || 0)}
            isFluid
            htmlAttributes={{ type: 'number', min: '1' }}
          />

          <div className='flex justify-end gap-3 pt-2'>
            <Button fill='outlined' size='small' onClick={() => setIsEditing(false)}>
              取消
            </Button>
            <Button fill='filled' size='small' isDisabled={!canSave} onClick={handleSave}>
              保存
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}