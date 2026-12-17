import { FC, useRef, useEffect, KeyboardEvent } from 'react';

interface EditableMessageBubbleProps {
  isEditing: boolean;
  editValue: string;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onConfirmEdit: (newContent: string) => void;
  onValueChange: (value: string) => void;
}

const EditableMessageBubble: FC<EditableMessageBubbleProps> = ({
  isEditing,
  editValue,
  onStartEdit,
  onCancelEdit,
  onConfirmEdit,
  onValueChange,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(editValue.length, editValue.length);
    }
  }, [isEditing, editValue.length]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancelEdit();
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (editValue.trim()) {
        onConfirmEdit(editValue);
      }
    }
  };

  const editButton = (
    <button
      type='button'
      onClick={onStartEdit}
      className='opacity-0 group-hover:opacity-100 transition-opacity duration-200 p-1 rounded hover:bg-black/5 dark:hover:bg-white/10'
      title='编辑消息'
    >
      <svg className='w-3.5 h-3.5 text-gray-500 dark:text-gray-400' fill='none' stroke='currentColor' viewBox='0 0 24 24' strokeWidth={2}>
        <path strokeLinecap='round' strokeLinejoin='round' d='M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125' />
      </svg>
    </button>
  );

  if (!isEditing) {
    return editButton;
  }

  return (
    <div className='w-full'>
      <textarea
        ref={textareaRef}
        value={editValue}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className='w-full resize-none bg-transparent text-[14px] leading-6 text-gray-900 dark:text-gray-100 focus:outline-none min-h-[48px] max-h-[200px]'
        rows={Math.max(2, editValue.split('\n').length)}
      />
      <div className='flex items-center justify-end gap-2 mt-2 pt-2 border-t border-gray-200 dark:border-gray-600'>
        <span className='text-[11px] text-gray-400 mr-auto'>Ctrl+Enter 发送</span>
        <button
          type='button'
          onClick={onCancelEdit}
          className='px-3 py-1 rounded-lg text-[12px] text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors'
        >
          取消
        </button>
        <button
          type='button'
          disabled={!editValue.trim()}
          onClick={() => onConfirmEdit(editValue)}
          className='px-3 py-1 rounded-lg text-[12px] text-white bg-[#4f6ef7] hover:bg-[#3b5de7] disabled:opacity-40 disabled:cursor-not-allowed transition-colors'
        >
          确认修改
        </button>
      </div>
    </div>
  );
};

export default EditableMessageBubble;