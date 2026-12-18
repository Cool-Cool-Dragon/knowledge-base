import { useState, useEffect, useCallback } from 'react';
import { Typography, Button, TextInput, Select, Banner } from '@neo4j-ndl/react';
import { embeddingModels, EmbeddingModelOption } from '../../utils/Constants';
import { getEmbeddingConfig, setEmbeddingConfig } from '../../utils/EmbeddingConfigUtils';
import {
  getEmbeddingModelStatus,
  downloadEmbeddingModelStream,
  EmbeddingModelStatus,
} from '../../services/ChangeEmbeddingModel';

const CLOUD_PROVIDERS = [
  { id: 'qwen', name: '通义千问 Embedding' },
  { id: 'openai', name: 'OpenAI Embedding' },
  { id: 'tencent', name: '腾讯混元 Embedding' },
  { id: 'custom', name: '自定义' },
];

type DownloadState = Record<string, { downloading: boolean; progress: number }>;

export function EmbeddingConfigPanel() {
  const [current, setCurrent] = useState(getEmbeddingConfig());
  const [modelStatuses, setModelStatuses] = useState<EmbeddingModelStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadStates, setDownloadStates] = useState<DownloadState>({});
  const [showCloudForm, setShowCloudForm] = useState(false);
  const [cloudProvider, setCloudProvider] = useState('');
  const [cloudModel, setCloudModel] = useState('');
  const [cloudDimension, setCloudDimension] = useState(1024);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [error, setError] = useState('');

  const fetchStatuses = useCallback(async (retries = 3) => {
    setLoading(true);
    for (let i = 0; i < retries; i++) {
      try {
        const statuses = await getEmbeddingModelStatus();
        setModelStatuses(statuses);
        setLoading(false);
        return;
      } catch (e) {
        if (i === retries - 1) {
          console.error('Failed to fetch model statuses after retries:', e);
          setLoading(false);
        } else {
          // Wait before retry (1s, 2s, 4s...)
          await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, i)));
        }
      }
    }
  }, []);

  useEffect(() => {
    setCurrent(getEmbeddingConfig());
    // Delay initial fetch to allow backend to initialize
    const timer = setTimeout(() => fetchStatuses(), 500);
    return () => clearTimeout(timer);
  }, [fetchStatuses]);

  const getStatus = (model: string): EmbeddingModelStatus | undefined => {
    return modelStatuses.find((s) => s.model === model);
  };

  const handleDownload = async (model: string) => {
    // Check if already downloaded
    const status = getStatus(model);
    if (status?.downloaded) {
      // Already downloaded, just refresh and select
      await fetchStatuses();
      const modelOption = embeddingModels.find((m) => m.model === model);
      if (modelOption) {
        handleSelectLocalModel(modelOption);
      }
      return;
    }

    setDownloadStates((prev) => ({
      ...prev,
      [model]: { downloading: true, progress: 0 },
    }));
    setError('');

    try {
      await downloadEmbeddingModelStream(model, (progress) => {
        if (progress.type === 'progress') {
          // Could parse percentage from message if backend provides it
        }
      });

      // Refresh statuses after download
      await fetchStatuses();
    } catch (e: any) {
      setError(e.message || '下载失败');
    } finally {
      setDownloadStates((prev) => {
        const next = { ...prev };
        delete next[model];
        return next;
      });
    }
  };

  const handleSelectLocalModel = (modelOption: EmbeddingModelOption) => {
    const status = getStatus(modelOption.model);
    if (!status?.downloaded) {
      setError('请先下载模型');
      return;
    }

    setEmbeddingConfig({
      provider: 'sentence-transformer',
      model: modelOption.model,
      dimension: modelOption.dimension,
      db_vector_dimension: modelOption.dimension,
    });
    setCurrent(getEmbeddingConfig());
    setError('');
  };

  const handleCloudProviderChange = (value: string) => {
    setCloudProvider(value);
    if (value === 'qwen') {
      setCloudModel('text-embedding-v3');
      setCloudDimension(1024);
    } else if (value === 'openai') {
      setCloudModel('text-embedding-3-small');
      setCloudDimension(1536);
    } else if (value === 'tencent') {
      setCloudModel('huanxing-emb-2024-07-31');
      setCloudDimension(1024);
    }
  };

  const handleSaveCloud = () => {
    if (!cloudProvider || !cloudModel || !cloudDimension) return;

    setEmbeddingConfig({
      provider: cloudProvider,
      model: cloudModel,
      dimension: cloudDimension,
      db_vector_dimension: cloudDimension,
    });

    const embConfig = getEmbeddingConfig() as any;
    embConfig.apiKey = apiKey;
    embConfig.baseUrl = baseUrl;
    localStorage.setItem('embeddingConfig', JSON.stringify(embConfig));

    setCurrent(getEmbeddingConfig());
    setShowCloudForm(false);
    setError('');
  };

  const localModels = embeddingModels.filter((m) => m.provider === 'sentence-transformer');

  const formatSize = (mb: number): string => {
    if (mb >= 1000) {
      return `${(mb / 1000).toFixed(1)}GB`;
    }
    return `${Math.round(mb)}MB`;
  };

  return (
    <div className='space-y-4'>
      {/* Current config */}
      <div className='flex items-center justify-between p-3 bg-nuetral-50 dark:bg-nuetral-900 rounded-lg'>
        <div>
          <Typography variant='body-medium' className='font-medium'>
            当前模型: {current.model}
          </Typography>
          <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
            {current.provider} · {current.dimension} 维
          </Typography>
        </div>
      </div>

      {error && (
        <Banner type='warning' usage='inline'>
          {error}
        </Banner>
      )}

      {/* Local models marketplace */}
      <div>
        <Typography variant='subheading-small' className='mb-3 font-medium'>
          本地模型 (Sentence Transformer)
        </Typography>
        {loading ? (
          <div className='text-center py-4'>
            <div className='animate-pulse h-2 bg-n-200 dark:bg-n-800 rounded w-full'></div>
            <Typography variant='body-small' className='mt-2'>
              加载模型状态...
            </Typography>
          </div>
        ) : (
          <div className='grid grid-cols-1 md:grid-cols-2 gap-3'>
            {localModels.map((model) => {
              const status = getStatus(model.model);
              const isDownloaded = status?.downloaded || false;
              const isDownloading = downloadStates[model.model]?.downloading || false;
              const isCurrent =
                current.provider === 'sentence-transformer' && current.model === model.model;

              return (
                <div
                  key={model.model}
                  className={`p-3 rounded-lg border-2 transition-colors ${
                    isCurrent
                      ? 'border-n-500 bg-n-50 dark:bg-n-950'
                      : 'border-n-200 dark:border-n-800 hover:border-n-300'
                  }`}
                >
                  <div className='flex justify-between items-start mb-2'>
                    <div>
                      <Typography variant='body-medium' className='font-medium'>
                        {model.label}
                      </Typography>
                      <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                        {model.description}
                      </Typography>
                    </div>
                    <span className='text-xs px-2 py-1 rounded bg-n-100 dark:bg-n-800'>
                      {model.dimension}维
                    </span>
                  </div>

                  <div className='flex items-center justify-between mt-3'>
                    <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
                      {isDownloaded
                        ? `已下载 · ${formatSize(status?.actual_size_mb || model.size_mb || 0)}`
                        : `约 ${formatSize(model.size_mb || 0)}`}
                    </Typography>

                    <div className='flex items-center gap-2'>
                      {isCurrent ? (
                        <span className='text-xs px-2 py-1 rounded bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'>
                          使用中
                        </span>
                      ) : isDownloading ? (
                        <div className='flex items-center gap-2'>
                          <div className='w-16 h-2 bg-n-200 dark:bg-n-800 rounded overflow-hidden'>
                            <div className='h-full bg-n-500 animate-pulse w-1/2'></div>
                          </div>
                          <span className='text-xs'>下载中...</span>
                        </div>
                      ) : (
                        <>
                          {!isDownloaded && (
                            <Button
                              fill='outlined'
                              size='small'
                              onClick={() => handleDownload(model.model)}
                            >
                              下载
                            </Button>
                          )}
                          {isDownloaded && !isCurrent && (
                            <Button
                              fill='filled'
                              size='small'
                              onClick={() => handleSelectLocalModel(model)}
                            >
                              使用
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cloud API providers */}
      <div>
        <div className='flex items-center justify-between mb-3'>
          <Typography variant='subheading-small' className='font-medium'>云端 API</Typography>
          <Button fill='outlined' size='small' onClick={() => setShowCloudForm(!showCloudForm)}>
            {showCloudForm ? '收起' : '配置云端模型'}
          </Button>
        </div>

        {showCloudForm && (
          <div className='p-4 border rounded-lg space-y-3'>
            <Select
              type='select'
              label='厂商'
              isFluid
              selectProps={{
                onChange: (newValue) => handleCloudProviderChange(newValue?.value || ''),
                options: CLOUD_PROVIDERS.map((p) => ({ label: p.name, value: p.id })),
                value: {
                  label: CLOUD_PROVIDERS.find((p) => p.id === cloudProvider)?.name || '',
                  value: cloudProvider,
                },
              }}
            />

            <TextInput
              label='模型名称'
              value={cloudModel}
              onChange={(e) => setCloudModel(e.target.value)}
              isFluid
            />

            <TextInput
              label='向量维度'
              value={String(cloudDimension)}
              onChange={(e) => setCloudDimension(parseInt(e.target.value) || 0)}
              isFluid
              htmlAttributes={{ type: 'number', min: '1' }}
            />

            {(cloudProvider === 'qwen' || cloudProvider === 'openai' || cloudProvider === 'custom') && (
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
                />
              </>
            )}

            <div className='flex justify-end gap-2 pt-2'>
              <Button fill='outlined' size='small' onClick={() => setShowCloudForm(false)}>
                取消
              </Button>
              <Button
                fill='filled'
                size='small'
                isDisabled={!cloudProvider || !cloudModel || !cloudDimension}
                onClick={handleSaveCloud}
              >
                保存
              </Button>
            </div>
          </div>
        )}

        {/* Show current cloud config if active */}
        {current.provider !== 'sentence-transformer' && !showCloudForm && (
          <div className='p-3 border rounded-lg bg-n-50 dark:bg-n-900'>
            <Typography variant='body-medium'>
              {CLOUD_PROVIDERS.find((p) => p.id === current.provider)?.name || current.provider}
            </Typography>
            <Typography variant='body-small' className='n-text-palette-neutral-text-weak'>
              {current.model} · {current.dimension}维
            </Typography>
          </div>
        )}
      </div>
    </div>
  );
}