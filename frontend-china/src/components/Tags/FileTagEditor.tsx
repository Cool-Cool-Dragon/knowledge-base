import { FC, useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { addTagAPI, removeTagAPI } from '../../services/TagAPI';
import { showNormalToast, showErrorToast } from '../../utils/Toasts';

interface FileTagEditorProps {
  fileName: string;
  currentTags: string[];
  allTags: string[];
  onSave: () => void;
  onClose: () => void;
  anchorRect: DOMRect;
}

const FileTagEditor: FC<FileTagEditorProps> = ({
  fileName,
  currentTags,
  allTags,
  onSave,
  onClose,
  anchorRect,
}) => {
  const [saving, setSaving] = useState(false);
  const [newTag, setNewTag] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const availableTags = allTags.filter((tag) => !currentTags.includes(tag));

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  const handleAddTag = async (tag: string) => {
    if (!tag.trim()) return;
    setSaving(true);
    try {
      await addTagAPI(fileName, tag.trim());
      showNormalToast('标签添加成功');
      setNewTag('');
      onSave();
    } catch (error) {
      showErrorToast('添加标签失败');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveTag = async (tag: string) => {
    setSaving(true);
    try {
      await removeTagAPI(fileName, tag);
      showNormalToast('标签移除成功');
      onSave();
    } catch (error) {
      showErrorToast('移除标签失败');
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddTag(newTag);
    }
  };

  // 计算弹出位置 - 如果下方空间不足则显示在上方
  const popoverHeight = 280; // 预估弹出层高度
  const spaceBelow = window.innerHeight - anchorRect.bottom;
  const showAbove = spaceBelow < popoverHeight;

  const top = showAbove
    ? anchorRect.top - popoverHeight - 4
    : anchorRect.bottom + 4;
  const left = Math.min(anchorRect.left, window.innerWidth - 280);

  const popover = (
    <div
      ref={containerRef}
      className='fixed z-[9999] w-[260px] p-3 bg-palette-neutral-bg-default border border-palette-neutral-border-strong rounded-lg shadow-xl'
      style={{ top, left }}
    >
      {/* 当前标签 */}
      <div className='mb-3'>
        <div className='text-xs text-palette-neutral-fg-weak mb-1.5'>当前标签</div>
        {currentTags.length === 0 ? (
          <span className='text-xs text-palette-neutral-fg-weak'>暂无标签</span>
        ) : (
          <div className='flex flex-wrap gap-1.5'>
            {currentTags.map((tag) => (
              <span
                key={tag}
                className='inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-normal bg-palette-primary-bg-subdued text-palette-primary-fg-default'
              >
                {tag}
                <button
                  onClick={() => handleRemoveTag(tag)}
                  disabled={saving}
                  className='w-4 h-4 flex items-center justify-center rounded-full hover:bg-palette-danger-bg-subdued hover:text-palette-danger-fg-default transition-colors'
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 添加标签输入 */}
      <div className='flex gap-2 mb-3'>
        <input
          ref={inputRef}
          type='text'
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder='输入新标签...'
          disabled={saving}
          className='flex-1 px-2 py-1.5 text-xs border border-palette-neutral-border-strong rounded bg-palette-neutral-bg-default focus:outline-none focus:border-palette-primary-border'
          style={{ fontSize: '12px' }}
        />
        <button
          onClick={() => handleAddTag(newTag)}
          disabled={saving || !newTag.trim()}
          className='px-3 py-1.5 text-xs bg-palette-primary-bg-default text-palette-primary-fg-default rounded hover:bg-palette-primary-bg-hover disabled:opacity-50 disabled:cursor-not-allowed'
          style={{ fontSize: '12px' }}
        >
          添加
        </button>
      </div>

      {/* 快速选择已有标签 */}
      {availableTags.length > 0 && (
        <div>
          <div className='text-xs text-palette-neutral-fg-weak mb-1.5'>快速添加</div>
          <div className='flex flex-wrap gap-1 max-h-[100px] overflow-y-auto'>
            {availableTags.slice(0, 8).map((tag) => (
              <button
                key={tag}
                onClick={() => handleAddTag(tag)}
                disabled={saving}
                className='px-2 py-1 text-xs font-normal leading-normal rounded bg-palette-neutral-bg-subdued hover:bg-palette-primary-bg-subdued transition-colors disabled:opacity-50'
                style={{ fontSize: '12px', lineHeight: '1.2' }}
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(popover, document.body);
};

export default FileTagEditor;