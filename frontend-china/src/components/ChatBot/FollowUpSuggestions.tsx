import { FC } from 'react';

interface FollowUpSuggestionsProps {
  suggestions: string[];
  onSelect: (suggestion: string) => void;
  visible: boolean;
}

const FollowUpSuggestions: FC<FollowUpSuggestionsProps> = ({ suggestions, onSelect, visible }) => {
  if (!visible || suggestions.length === 0) return null;

  return (
    <div className='flex flex-wrap gap-2 mt-2 animate-[fadeIn_0.3s_ease-in]'>
      {suggestions.map((suggestion, idx) => (
        <button
          key={idx}
          type='button'
          onClick={() => onSelect(suggestion)}
          className='px-3 py-1.5 rounded-full text-[12px] bg-gray-50 dark:bg-gray-700/50 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:text-blue-600 dark:hover:text-blue-300 hover:border-blue-300 dark:hover:border-blue-700 transition-colors cursor-pointer'
        >
          {suggestion}
        </button>
      ))}
    </div>
  );
};

export default FollowUpSuggestions;