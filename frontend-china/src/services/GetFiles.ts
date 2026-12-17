import { SourceListServerData, UserCredentials } from '../types';
import api, { createCredentialsFormData } from '../API/Index';

export interface GetSourceNodesParams {
  skip?: number;
  limit?: number;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
  search?: string;
  status_filter?: string;
  tag_filter?: string;
}

export const getSourceNodes = async (userCredentials: UserCredentials, params: GetSourceNodesParams = {}) => {
  try {
    const formdata = createCredentialsFormData(userCredentials);
    // 添加分页和筛选参数
    if (params.skip !== undefined) formdata.append('skip', String(params.skip));
    if (params.limit !== undefined) formdata.append('limit', String(params.limit));
    if (params.sort_by) formdata.append('sort_by', params.sort_by);
    if (params.sort_order) formdata.append('sort_order', params.sort_order);
    if (params.search) formdata.append('search', params.search);
    if (params.status_filter) formdata.append('status_filter', params.status_filter);
    if (params.tag_filter) formdata.append('tag_filter', params.tag_filter);

    const response = await api.post<SourceListServerData>(`/sources_list`, formdata);
    return response;
  } catch (error) {
    console.log(error);
    throw error;
  }
};
