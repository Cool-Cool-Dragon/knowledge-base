import { FC, useState } from 'react';
import { DocumentTextIconOutline, GlobeAltIconOutline } from '@neo4j-ndl/react/icons';

interface InlineSourcesProps {
  sources?: string[];
  model?: string;
  responseTime?: number;
}

const InlineSources: FC<InlineSourcesProps> = ({ sources, model, responseTime }) => {
  const [expanded, setExpanded] = useState(false);

  if (!sources || sources.length === 0) return null;

  return (
    <div className='mt-2 pt-2 border-t border-gray-100 dark:border-gray-700'>
      <button
        type='button'
        onClick={() => setExpanded(!expanded)}
        className='inline-flex items-center gap-1.5 text-[12px] text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors'
      >
        <DocumentTextIconOutline className='w-3.5 h-3.5' />
        <span>{sources.length} 个来源</span>
        <svg
          className={`w-3 h-3 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          fill='none'
          stroke='currentColor'
          viewBox='0 0 24 24'
        >
          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
        </svg>
      </button>
      {expanded && (
        <div className='mt-1.5 space-y-1'>
          {sources.map((source, idx) => (
            <div key={idx} className='flex items-center gap-1.5 text-[12px] text-gray-500 dark:text-gray-400 truncate max-w-[320px]'>
              {source.startsWith('http') ? (
                <GlobeAltIconOutline className='w-3 h-3 flex-shrink-0' />
              ) : (
                <DocumentTextIconOutline className='w-3 h-3 flex-shrink-0' />
              )}
              <span className='truncate'>{source}</span>
            </div>
          ))}
          {model && (
            <div className='text-[11px] text-gray-400 dark:text-gray-500 pt-1'>
              {model}
              {responseTime ? ` · ${(responseTime / 1000).toFixed(1)}s` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default InlineSources;