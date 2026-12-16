import { FC, useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  Typography,
  LoadingSpinner,
  TextInput,
} from '@neo4j-ndl/react';
import { getTagsAPI, createTagAPI, deleteTagAPI } from '../../services/TagAPI';
import { showNormalToast, showErrorToast } from '../../utils/Toasts';

interface TagManagerProps {
  open: boolean;
  onClose: () => void;
  onTagsChange?: () => void;
}

const TagManager: FC<TagManagerProps> = ({ open, onClose, onTagsChange }) => {
  const [allTags, setAllTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      loadTags();
    }
  }, [open]);

  const loadTags = async () => {
    setLoading(true);
    try {
      const response = await getTagsAPI();
      if (response.status === 'Success' && response.data?.tags) {
        setAllTags(response.data.tags);
      }
    } catch (error) {
      showErrorToast('加载标签失败');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTag = async () => {
    const tag = newTag.trim();
    if (!tag) {
      showErrorToast('标签不能为空');
      return;
    }
    if (tag.length > 50) {
      showErrorToast('标签长度不能超过50字符');
      return;
    }

    setSaving(true);
    try {
      await createTagAPI(tag);
      showNormalToast(`标签 "${tag}" 创建成功`);
      setNewTag('');
      onTagsChange?.();
      loadTags();
    } catch (error) {
      showErrorToast('创建标签失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTag = async (tag: string) => {
    setSaving(true);
    try {
      await deleteTagAPI(tag);
      showNormalToast(`标签 "${tag}" 已删除`);
      onTagsChange?.();
      loadTags();
    } catch (error) {
      showErrorToast('删除标签失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      modalProps={{ className: 'w-[450px]' }}
      size='unset'
      isOpen={open}
      onClose={onClose}
      htmlAttributes={{ 'aria-labelledby': 'tag-manager-title' }}
    >
      <Dialog.Header htmlAttributes={{ id: 'tag-manager-title' }}>
        标签管理
      </Dialog.Header>
      <Dialog.Content className='flex flex-col gap-4 p-4'>
        {loading ? (
          <div className='flex justify-center items-center py-8'>
            <LoadingSpinner size='medium' />
          </div>
        ) : (
          <>
            {/* 创建新标签 */}
            <div className='flex gap-2 items-end'>
              <div className='flex-1'>
                <TextInput
                  label='新标签名称'
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder='输入标签名称'
                  isDisabled={saving}
                />
              </div>
              <Button
                onClick={handleCreateTag}
                isDisabled={saving || !newTag.trim()}
              >
                创建
              </Button>
            </div>

            {/* 标签列表 */}
            <div>
              <Typography variant='subheading-medium' className='mb-3'>
                已有标签 ({allTags.length})
              </Typography>
              {allTags.length === 0 ? (
                <Typography variant='body-small' className='text-palette-neutral-fg-weak'>
                  暂无标签，请先创建
                </Typography>
              ) : (
                <div className='flex flex-wrap gap-2'>
                  {allTags.map((tag) => (
                    <span
                      key={tag}
                      className='inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-normal bg-palette-primary-bg-subdued text-palette-primary-fg-default'
                    >
                      {tag}
                      <button
                        onClick={() => handleDeleteTag(tag)}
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

            {/* 提示 */}
            <Typography variant='body-small' className='text-palette-neutral-fg-weak mt-2'>
              提示：在文件列表中点击标签可为文件添加/移除标签
            </Typography>
          </>
        )}
      </Dialog.Content>
      <Dialog.Actions>
        <Button onClick={onClose}>关闭</Button>
      </Dialog.Actions>
    </Dialog>
  );
};

export default TagManager;