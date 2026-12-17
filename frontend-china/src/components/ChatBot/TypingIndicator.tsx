import { FC } from 'react';

interface TypingIndicatorProps {
  isTyping: boolean;
  isLoading: boolean;
}

const TypingIndicator: FC<TypingIndicatorProps> = ({ isTyping, isLoading }) => {
  if (isLoading && !isTyping) {
    return (
      <div className='flex items-center gap-1 py-1'>
        <span className='typing-dot w-1.5 h-1.5 rounded-full bg-gray-400 dark:bg-gray-500' style={{ animationDelay: '0s' }} />
        <span className='typing-dot w-1.5 h-1.5 rounded-full bg-gray-400 dark:bg-gray-500' style={{ animationDelay: '0.2s' }} />
        <span className='typing-dot w-1.5 h-1.5 rounded-full bg-gray-400 dark:bg-gray-500' style={{ animationDelay: '0.4s' }} />
      </div>
    );
  }

  if (isTyping) {
    return <span className='typing-cursor inline-block w-0.5 h-4 ml-0.5 align-middle bg-gray-600 dark:bg-gray-300' />;
  }

  return null;
};

export default TypingIndicator;