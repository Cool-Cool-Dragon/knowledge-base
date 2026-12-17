import { FC } from 'react';
import { CustomFile } from '../../types';
import { XMarkIconOutline, DocumentTextIconOutline } from '@neo4j-ndl/react/icons';

interface ActiveContextBarProps {
  selectedFiles: CustomFile[];
  currentMode: string[];
  onRemoveFile: (fileId: string) => void;
}

const ActiveContextBar: FC<ActiveContextBarProps> = ({ selectedFiles, onRemoveFile }) => {
  if (selectedFiles.length === 0) return null;

  return (
    <div className='flex flex-wrap items-center gap-1.5 px-3 pt-2.5 text-[12px]'>
      <div className='flex items-center gap-1 flex-wrap'>
        {selectedFiles.map((file) => (
          <span
            key={file.id}
            className='inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 max-w-[140px]'
          >
            <DocumentTextIconOutline className='w-3 h-3 flex-shrink-0' />
            <span className='truncate'>{file.name}</span>
            <button
              type='button'
              onClick={() => onRemoveFile(file.id)}
              className='ml-0.5 opacity-50 hover:opacity-100 transition-opacity flex-shrink-0'
            >
              <XMarkIconOutline className='w-3 h-3' />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
};

export default ActiveContextBar;