import api, { createCredentialsFormData } from '../API/Index';
import { UserCredentials } from '../types';

interface ChangeEmbeddingModelParams {
  userCredentials: UserCredentials;
  embeddingProvider: string;
  embeddingModel: string;
}

interface EmbeddingProgressCallback {
  (progress: {
    type: 'start' | 'progress' | 'success' | 'error';
    message: string;
    data?: any;
  }): void;
}

const changeEmbeddingModelAPI = async ({
  userCredentials,
  embeddingProvider,
  embeddingModel,
}: ChangeEmbeddingModelParams) => {
  try {
    const formData = createCredentialsFormData(userCredentials);
    formData.append('embedding_provider', embeddingProvider);
    formData.append('embedding_model', embeddingModel);

    const response = await api.post(`/change_embedding_model`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response;
  } catch (error) {
    console.log('Error changing embedding model:', error);
    throw error;
  }
};

/**
 * Change embedding model with SSE progress streaming
 */
const changeEmbeddingModelStream = async (
  params: ChangeEmbeddingModelParams,
  onProgress: EmbeddingProgressCallback
): Promise<void> => {
  const { userCredentials, embeddingProvider, embeddingModel } = params;

  // Build query params
  const queryParams = new URLSearchParams({
    embedding_provider: embeddingProvider,
    embedding_model: embeddingModel,
  });

  // Add credentials to query string for session-based auth
  const creds = createCredentialsFormData(userCredentials);
  queryParams.append('uri', creds.get('uri') as string);
  queryParams.append('userName', creds.get('userName') as string);
  queryParams.append('password', creds.get('password') as string);
  if (creds.get('database')) {
    queryParams.append('database', creds.get('database') as string);
  }

  const eventSource = new EventSource(
    `${import.meta.env.VITE_BACKEND_API_URL}/change_embedding_model_stream?${queryParams.toString()}`,
    { withCredentials: true }
  );

  return new Promise((resolve, reject) => {
    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        onProgress(data);

        if (data.type === 'success' || data.type === 'error') {
          eventSource.close();
          if (data.type === 'success') {
            resolve();
          } else {
            reject(new Error(data.message));
          }
        }
      } catch (error) {
        console.error('Error parsing SSE event:', error);
      }
    };

    eventSource.onerror = (error) => {
      console.error('EventSource error:', error);
      eventSource.close();
      reject(error);
    };
  });
};

export interface EmbeddingModelStatus {
  model: string;
  display_name: string;
  description: string;
  dimension: number;
  size_mb: number;
  downloaded: boolean;
  actual_size_mb: number;
}

const getEmbeddingModelStatus = async (): Promise<EmbeddingModelStatus[]> => {
  try {
    const response = await api.post(`/embedding_model_status`);
    const data = response.data?.data || response.data;
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.log('Error fetching embedding model status:', error);
    return [];
  }
};

const downloadEmbeddingModel = async (model: string): Promise<void> => {
  try {
    const response = await api.post(`/download_embedding_model`, null, {
      params: { model },
    });
    return response.data;
  } catch (error) {
    console.log('Error downloading embedding model:', error);
    throw error;
  }
};

const downloadEmbeddingModelStream = async (
  model: string,
  onProgress: EmbeddingProgressCallback
): Promise<void> => {
  const eventSource = new EventSource(
    `${import.meta.env.VITE_BACKEND_API_URL}/download_embedding_model_stream?model=${encodeURIComponent(model)}`,
    { withCredentials: true }
  );

  return new Promise((resolve, reject) => {
    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        onProgress(data);

        if (data.type === 'success' || data.type === 'error') {
          eventSource.close();
          if (data.type === 'success') {
            resolve();
          } else {
            reject(new Error(data.message));
          }
        }
      } catch (error) {
        console.error('Error parsing SSE event:', error);
      }
    };

    eventSource.onerror = (error) => {
      console.error('EventSource error:', error);
      eventSource.close();
      reject(error);
    };
  });
};

export { changeEmbeddingModelAPI, changeEmbeddingModelStream, getEmbeddingModelStatus, downloadEmbeddingModel, downloadEmbeddingModelStream };
export type { EmbeddingProgressCallback };
