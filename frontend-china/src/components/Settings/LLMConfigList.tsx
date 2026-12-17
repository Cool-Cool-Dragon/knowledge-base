import { useState, useEffect } from 'react';
import { useLLMConfig } from '../../context/LLMConfigContext';
import { getProviderById } from '../../utils/llmProviderPresets';
import { Typography, Button, TextInput } from '@neo4j-ndl/react';
import { TrashIconOutline } from '@neo4j-ndl/react/icons';
import { listBackendLLMConfigs, BackendLLMConfig } from '../../services/ListLLMConfigs';

export function LLMConfigList() {
  const { configs, selectedConfig, selectConfig, deleteConfig, addConfig, updateConfig } = useLLMConfig();
  const [backendConfigs, setBackendConfigs] = useState<BackendLLMConfig[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: '', model: '', baseUrl: '', apiKey: '', maxTokens: 8192 });

  useEffect(() => {
    if (configs.length === 0) {
      listBackendLLMConfigs().then((list) => {
        if (list.length > 0) setBackendConfigs(list);
      }).catch(() => {});
    }
  }, []);

  const handleImport = (bc: BackendLLMConfig) => {
    const alreadyExists = configs.some((c) => c.name === bc.key && c.model === bc.model);
    if (alreadyExists) return;
    addConfig({
      name: bc.key,
      provider: 'custom',
      model: bc.model,
      baseUrl: bc.base_url,
      apiKey: bc.api_key || '',
      maxTokens: 8192,
    });
    setBackendConfigs((prev) => prev?.filter((c) => c.key !== bc.key) ?? null);
  };

  const startEdit = (config: typeof configs[0]) => {
    setEditingId(config.id);
    setEditForm({
      name: config.name,
      model: config.model,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      maxTokens: config.maxTokens || 8192,
    });
  };

  const saveEdit = () => {
    if (!editingId) return;
    updateConfig(editingId, {
      name: editForm.name,
      model: editForm.model,
      baseUrl: editForm.baseUrl,
      apiKey: editForm.apiKey,
      maxTokens: editForm.maxTokens,
    });
    setEditingId(null);
  };

  const canSaveEdit = editForm.name && editForm.model && editForm.baseUrl;

  if (configs.length === 0) {
    return (
      <div className='n-flex n-flex-col n-gap-token-3'>
        {backendConfigs && backendConfigs.length > 0 ? (
          <div>
            <Typography variant='body-small' className='n-text-palette-neutral-text-weak mb-2'>
              检测到后端已配置的模型，点击导入：
            </Typography>
            <div className='n-flex n-flex-col n-gap-token-2'>
              {backendConfigs.map((bc) => (
                <div
                  key={bc.key}
                  className='flex items-center justify-between p-2.5 rounded-lg n-bg-palette-neutral-bg-weak hover:n-bg-palette-neutral-bg-strong transition-colors'
                >
                  <div className='min-w-0'>
                    <Typography variant='body-medium' className='font-medium truncate'>
                      {bc.key}
                    </Typography>
                    <Typography variant='body-small' className='n-text-palette-neutral-text-weak truncate'>
                      {bc.model} · {bc.base_url || '默认'}
                    </Typography>
                  </div>
                  <Button fill='outlined' size='small' onClick={() => handleImport(bc)}>
                    导入
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className='p-6 text-center n-bg-palette-neutral-bg-weak rounded-lg'>
            <Typography variant='body-medium' className='n-text-palette-neutral-text-weak'>
              暂无配置，点击上方"添加模型"按钮开始
            </Typography>
          </div>
        )}
      </div>
    );
  }

  const uniqueConfigs = configs.filter((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i);

  return (
    <div className='space-y-2'>
      {uniqueConfigs.map((config) => {
        const provider = getProviderById(config.provider);
        const isSelected = selectedConfig?.id === config.id;
        const isEditing = editingId === config.id;

        if (isEditing) {
          return (
            <div
              key={config.id}
              className='p-3 rounded-lg n-bg-palette-neutral-bg-weak n-flex n-flex-col n-gap-token-3'
            >
              <TextInput
                label='配置名称'
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                isFluid
              />
              <TextInput
                label='模型名称'
                value={editForm.model}
                onChange={(e) => setEditForm({ ...editForm, model: e.target.value })}
                isFluid
              />
              <TextInput
                label='API Base URL'
                value={editForm.baseUrl}
                onChange={(e) => setEditForm({ ...editForm, baseUrl: e.target.value })}
                isFluid
              />
              <TextInput
                label='API Key'
                value={editForm.apiKey}
                onChange={(e) => setEditForm({ ...editForm, apiKey: e.target.value })}
                isFluid
                htmlAttributes={{ type: 'password' }}
              />
              <div className='flex justify-end gap-2'>
                <Button fill='outlined' size='small' onClick={() => setEditingId(null)}>
                  取消
                </Button>
                <Button fill='filled' size='small' isDisabled={!canSaveEdit} onClick={saveEdit}>
                  保存
                </Button>
              </div>
            </div>
          );
        }

        return (
          <div
            key={config.id}
            onClick={() => {
              if (isSelected) {
                startEdit(config);
              } else {
                selectConfig(config.id);
              }
            }}
            className={`
              group flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors
              ${isSelected
                ? 'n-bg-palette-primary-bg-weak border n-border-palette-primary-border-strong'
                : 'n-bg-palette-neutral-bg-weak hover:n-bg-palette-neutral-bg-strong'
              }
            `}
          >
            {/* Provider avatar */}
            <div className={`
              w-8 h-8 rounded-lg flex items-center justify-center shrink-0
              ${isSelected
                ? 'n-bg-palette-primary-bg-selected n-text-palette-primary-text'
                : 'n-bg-palette-neutral-bg-strong n-text-palette-neutral-text-default'
              }
            `}>
              <Typography variant='body-small' className='font-semibold'>
                {provider?.name?.charAt(0) || config.provider.charAt(0).toUpperCase()}
              </Typography>
            </div>

            {/* Config info */}
            <div className='flex-1 min-w-0'>
              <div className='flex items-center gap-2'>
                <Typography variant='body-medium' className='font-medium truncate'>
                  {config.name}
                </Typography>
                {isSelected && (
                  <span className='shrink-0 px-1.5 py-0.5 text-[11px] rounded-full n-bg-palette-primary-bg-selected n-text-palette-primary-text'>
                    使用中
                  </span>
                )}
              </div>
              <Typography variant='body-small' className='n-text-palette-neutral-text-weak truncate'>
                {provider?.name || config.provider} · {config.model}
              </Typography>
            </div>

            {/* Actions */}
            <div className={`flex items-center gap-1 transition-all ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
              {isSelected && (
                <span className='text-[11px] n-text-palette-neutral-text-weak mr-1'>
                  点击编辑
                </span>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm('确定要删除这个配置吗？')) {
                    deleteConfig(config.id);
                  }
                }}
                className='p-1 rounded n-text-palette-neutral-text-weak hover:n-text-palette-danger-text-strong transition-colors'
              >
                <TrashIconOutline />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}