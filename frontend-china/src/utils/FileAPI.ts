import { Method } from 'axios';
import { url } from './Utils';
import { ExtractParams, UploadParams } from '../types';
import { apiCall } from '../services/CommonAPI';
import { getEmbeddingProvider, getEmbeddingModel } from './EmbeddingConfigUtils';

// Upload Call
export const uploadAPI = async (
  file: Blob,
  model: string,
  chunkNumber: number,
  totalChunks: number,
  originalname: string,
  uploadId: string
): Promise<any> => {
  const urlUpload = `${url()}/upload`;
  const method: Method = 'post';
  const additionalParams: UploadParams = { file, model, chunkNumber, totalChunks, originalname, uploadId };
  const response = await apiCall(urlUpload, method, additionalParams);
  return response;
};

// Extract call
export const extractAPI = async (
  model: string,
  source_type: string,
  retry_condition: string,
  source_url?: string,
  file_name?: string,
  allowedNodes?: string[],
  allowedRelationship?: string[],
  token_chunk_size?: number,
  chunk_overlap?: number,
  chunks_to_combine?: number,
  additional_instructions?: string
): Promise<any> => {
  const urlExtract = `${url()}/extract`;
  const method: Method = 'post';
  const embeddingProvider = getEmbeddingProvider();
  const embeddingModel = getEmbeddingModel();
  let additionalParams: ExtractParams;
  if (source_type === 'Wikipedia') {
    additionalParams = {
      model,
      wiki_query: file_name,
      source_type,
      file_name,
      allowedNodes,
      allowedRelationship,
      token_chunk_size,
      chunk_overlap,
      chunks_to_combine,
      retry_condition,
      additional_instructions,
      embedding_provider: embeddingProvider,
      embedding_model: embeddingModel,
    };
  } else if (source_type === 'youtube') {
    additionalParams = {
      model,
      source_url,
      source_type,
      file_name,
      allowedNodes,
      allowedRelationship,
      token_chunk_size,
      chunk_overlap,
      chunks_to_combine,
      retry_condition,
      additional_instructions,
      embedding_provider: embeddingProvider,
      embedding_model: embeddingModel,
    };
  } else if (source_type === 'web-url') {
    additionalParams = {
      model,
      source_url,
      source_type,
      file_name,
      allowedNodes,
      allowedRelationship,
      token_chunk_size,
      chunk_overlap,
      chunks_to_combine,
      retry_condition,
      additional_instructions,
      embedding_provider: embeddingProvider,
      embedding_model: embeddingModel,
    };
  } else {
    additionalParams = {
      model,
      source_type,
      file_name,
      allowedNodes,
      allowedRelationship,
      token_chunk_size,
      chunk_overlap,
      chunks_to_combine,
      retry_condition,
      additional_instructions,
      embedding_provider: embeddingProvider,
      embedding_model: embeddingModel,
    };
  }
  const response = await apiCall(urlExtract, method, additionalParams);
  return response;
};
