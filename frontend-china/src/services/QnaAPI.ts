import api from '../API/Index';
import { getEmbeddingProvider, getEmbeddingModel } from '../utils/EmbeddingConfigUtils';
import { TemporaryContext } from '../types';

export const chatBotAPI = async (
  question: string,
  session_id: string,
  model: string,
  mode: string,
  document_names?: (string | undefined)[],
  additionalContext?: TemporaryContext,
  signal?: AbortSignal
) => {
  try {
    const formData = new FormData();
    formData.append('question', question);
    formData.append('session_id', session_id);
    formData.append('model', model);
    formData.append('mode', mode);
    formData.append('document_names', JSON.stringify(document_names));
    if (additionalContext) {
      formData.append('additional_context', JSON.stringify(additionalContext));
    }
    const embeddingProvider = getEmbeddingProvider();
    const embeddingModel = getEmbeddingModel();
    formData.append('embedding_provider', embeddingProvider);
    formData.append('embedding_model', embeddingModel);
    const startTime = Date.now();
    const response = await api.post(`/chat_bot`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      signal,
    });
    const endTime = Date.now();
    const timeTaken = endTime - startTime;
    return { response: response, timeTaken: timeTaken };
  } catch (error) {
    console.error('Error posting question:', error);
    throw error;
  }
};

export const getChatHistoryAPI = async () => {
  try {
    const formData = new FormData();
    const response = await api.post(`/chat_history`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response;
  } catch (error) {
    console.error('Error fetching chat history:', error);
    throw error;
  }
};

export const cancelChatAPI = async (session_id: string) => {
  try {
    const formData = new FormData();
    formData.append('session_id', session_id);
    await api.post(`/chat_cancel`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
  } catch (error) {
    console.error('Error cancelling chat:', error);
  }
};

export const clearChatAPI = async (session_id: string) => {
  try {
    const formData = new FormData();
    formData.append('session_id', session_id);
    const response = await api.post(`/clear_chat_bot`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response;
  } catch (error) {
    console.error('Error posting question:', error);
    throw error;
  }
};
