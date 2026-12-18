import { FC, useRef, useEffect, useCallback, KeyboardEvent, ClipboardEvent } from 'react';

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onPaste?: (text: string) => void;
  onCommandTrigger?: (query: string) => void;
  disabled?: boolean;
  maxLength?: number;
}

const ChatInput: FC<ChatInputProps> = ({
  value,
  onChange,
  onSubmit,
  onPaste,
  onCommandTrigger,
  disabled,
  maxLength = 5000,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isComposing = useRef(false);

  const adjustHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Cmd+Enter (Mac) or Ctrl+Enter (Windows) to send
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !isComposing.current) {
      e.preventDefault();
      if (value.trim() && !disabled) {
        onSubmit();
      }
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText = e.clipboardData.getData('text');
    if (pastedText.length > 200 && onPaste) {
      e.preventDefault();
      onPaste(pastedText);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newValue = e.target.value;
    onChange(newValue);

    if (onCommandTrigger) {
      const lastLine = newValue.split('\n').pop() || '';
      if (lastLine.startsWith('/')) {
        onCommandTrigger(lastLine.slice(1));
      }
    }
  };

  return (
    <textarea
      ref={textareaRef}
      value={value}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onCompositionStart={() => { isComposing.current = true; }}
      onCompositionEnd={() => {
        setTimeout(() => { isComposing.current = false; }, 0);
      }}
      onPaste={handlePaste}
      placeholder='输入消息，Cmd+Enter 发送'
      disabled={disabled}
      rows={1}
      maxLength={maxLength}
      className='w-full resize-none bg-transparent text-[14px] leading-6 text-gray-800 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed'
      style={{ minHeight: '80px', maxHeight: '240px' }}
    />
  );
};

export default ChatInput;