import { FC, useState, useEffect, useRef } from 'react';
import { CustomFile } from '../../types';
import { DocumentTextIconOutline } from '@neo4j-ndl/react/icons';

interface FilePickerPopoverProps {
  files: CustomFile[];
  selectedIds: string[];
  onToggle: (fileId: string) => void;
  onClose: () => void;
}

const FilePickerPopover: FC<FilePickerPopoverProps> = ({ files, selectedIds, onToggle, onClose }) => {
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  const filtered = search
    ? files.filter((f) => (f.name || '').toLowerCase().includes(search.toLowerCase()))
    : files;

  return (
    <div
      ref={ref}
      className='absolute bottom-full left-0 mb-2 w-72 max-h-64 overflow-hidden rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 shadow-lg z-50 flex flex-col'
    >
      <div className='p-2 border-b border-gray-100 dark:border-gray-700'>
        <input
          type='text'
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder='搜索文件...'
          className='w-full px-2.5 py-1.5 text-[12px] rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-800 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-400'
          autoFocus
        />
      </div>
      <div className='flex-1 overflow-y-auto p-1'>
        {filtered.length === 0 ? (
          <div className='px-3 py-4 text-center text-[12px] text-gray-400'>无匹配文件</div>
        ) : (
          filtered.map((file) => {
            const isSelected = selectedIds.includes(file.id);
            return (
              <button
                key={file.id}
                type='button'
                onClick={() => onToggle(file.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[12px] transition-colors ${
                  isSelected
                    ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                    : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
              >
                <DocumentTextIconOutline className='w-3.5 h-3.5 flex-shrink-0' />
                <span className='truncate flex-1'>{file.name}</span>
                {isSelected && (
                  <svg className='w-3.5 h-3.5 text-blue-500 flex-shrink-0' fill='none' stroke='currentColor' viewBox='0 0 24 24' strokeWidth={2.5}>
                    <path strokeLinecap='round' strokeLinejoin='round' d='M4.5 12.75l6 6 9-13.5' />
                  </svg>
                )}
              </button>
            );
          })
        )}
      </div>
      <div className='px-3 py-1.5 border-t border-gray-100 dark:border-gray-700 text-[11px] text-gray-400'>
        已选 {selectedIds.length} / {files.length} 个文件
      </div>
    </div>
  );
};

export default FilePickerPopover;