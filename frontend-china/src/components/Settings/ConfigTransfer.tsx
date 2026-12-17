import { useRef, useState } from 'react';
import { Button } from '@neo4j-ndl/react';
import { exportConfigs, importConfigs } from '../../utils/configStorage';

export function ConfigTransfer() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleExport = () => {
    const json = exportConfigs();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coolkb-config-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage({ type: 'success', text: '配置已导出' });
    setTimeout(() => setMessage(null), 3000);
  };

  const handleImport = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const json = reader.result as string;
      const result = importConfigs(json, { includeApiKeys: true });
      if (result.success) {
        setMessage({ type: 'success', text: '配置导入成功，刷新页面生效' });
      } else {
        setMessage({ type: 'error', text: result.message });
      }
      setTimeout(() => setMessage(null), 4000);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div>
      <div className='flex items-center gap-3'>
        <Button fill='outlined' size='small' onClick={handleExport}>
          导出配置
        </Button>
        <Button fill='outlined' size='small' onClick={handleImport}>
          导入配置
        </Button>
        <input
          ref={fileInputRef}
          type='file'
          accept='.json'
          onChange={handleFileChange}
          className='hidden'
        />
      </div>
      {message && (
        <p className={`mt-2 text-[12px] ${message.type === 'success' ? 'text-green-600' : 'text-red-500'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}