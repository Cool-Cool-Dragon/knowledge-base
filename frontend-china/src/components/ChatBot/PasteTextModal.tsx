import { FC } from 'react';
import { Modal, Button, Typography } from '@neo4j-ndl/react';

interface PasteTextModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUseAsContext: (text: string) => void;
  onUseAsQuestion: (text: string) => void;
  pastedText: string;
}

const PasteTextModal: FC<PasteTextModalProps> = ({ isOpen, onClose, onUseAsContext, onUseAsQuestion, pastedText }) => {
  const preview = pastedText.length > 300 ? pastedText.slice(0, 300) + '...' : pastedText;
  const charCount = pastedText.length;

  return (
    <Modal
      modalProps={{
        id: 'paste-text-modal',
        className: 'n-p-token-4 n-bg-palette-neutral-bg-weak n-rounded-lg max-w-lg',
      }}
      onClose={onClose}
      isOpen={isOpen}
      size={'medium'}
    >
      <div className='space-y-4'>
        <Typography variant='h6'>检测到长文本粘贴</Typography>
        <Typography variant='body-medium' className='text-gray-500'>
          粘贴内容包含 {charCount} 个字符。您可以选择以下方式处理：
        </Typography>

        <div className='p-3 rounded-lg bg-gray-100 dark:bg-gray-800 max-h-40 overflow-y-auto'>
          <pre className='text-xs text-gray-600 dark:text-gray-300 whitespace-pre-wrap'>{preview}</pre>
        </div>

        <div className='flex gap-2 justify-end'>
          <Button fill='outlined' size='medium' onClick={onClose}>
            取消
          </Button>
          <Button
            fill='outlined'
            size='medium'
            onClick={() => {
              onUseAsQuestion(pastedText);
              onClose();
            }}
          >
            作为问题发送
          </Button>
          <Button
            fill='filled'
            size='medium'
            onClick={() => {
              onUseAsContext(pastedText);
              onClose();
            }}
          >
            作为上下文附加
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default PasteTextModal;