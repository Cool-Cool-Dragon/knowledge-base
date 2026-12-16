import api from '../API/Index';

export interface TagResponse {
  status: string;
  data?: { tags: string[] };
  message?: string;
  error?: string;
}

export interface BatchTagResponse {
  status: string;
  data?: { success: boolean; count: number };
  message?: string;
  error?: string;
}

export const getTagsAPI = async (): Promise<TagResponse> => {
  const response = await api.get('/tags');
  return response.data;
};

export const createTagAPI = async (tag: string): Promise<TagResponse> => {
  const formData = new FormData();
  formData.append('tag', tag);
  const response = await api.post('/tags', formData);
  return response.data;
};

export const deleteTagAPI = async (tag: string): Promise<TagResponse> => {
  const response = await api.delete(`/tags/${encodeURIComponent(tag)}`);
  return response.data;
};

export const getDocumentTagsAPI = async (fileName: string): Promise<TagResponse> => {
  const response = await api.get(`/document/${encodeURIComponent(fileName)}/tags`);
  return response.data;
};

export const addTagAPI = async (fileName: string, tag: string): Promise<TagResponse> => {
  const formData = new FormData();
  formData.append('tag', tag);
  const response = await api.post(`/document/${encodeURIComponent(fileName)}/tags`, formData);
  return response.data;
};

export const removeTagAPI = async (fileName: string, tag: string): Promise<TagResponse> => {
  const response = await api.delete(`/document/${encodeURIComponent(fileName)}/tags/${encodeURIComponent(tag)}`);
  return response.data;
};

export const batchAddTagsAPI = async (fileNames: string[], tags: string[]): Promise<BatchTagResponse> => {
  const formData = new FormData();
  formData.append('file_names', JSON.stringify(fileNames));
  formData.append('tags', JSON.stringify(tags));
  const response = await api.post('/tags/batch', formData);
  return response.data;
};

export const batchRemoveTagsAPI = async (fileNames: string[], tags: string[]): Promise<BatchTagResponse> => {
  const formData = new FormData();
  formData.append('file_names', JSON.stringify(fileNames));
  formData.append('tags', JSON.stringify(tags));
  const response = await api.post('/tags/batch_remove', formData);
  return response.data;
};

// 从所有文档移除指定标签
export const batchRemoveTagsFromAllDocuments = async (tag: string): Promise<BatchTagResponse> => {
  const response = await api.delete(`/tags/${encodeURIComponent(tag)}/from_all`);
  return response.data;
};

// 重命名文档
export interface RenameResponse {
  status: string;
  data?: { newFileName: string };
  message?: string;
  error?: string;
}

export const renameDocumentAPI = async (oldName: string, newName: string): Promise<RenameResponse> => {
  const response = await api.post('/document/rename', { old_name: oldName, new_name: newName });
  return response.data;
};