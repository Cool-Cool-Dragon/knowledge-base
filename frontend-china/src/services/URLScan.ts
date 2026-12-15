import { ScanProps, ServerResponse, UserCredentials } from '../types';
import api, { createCredentialsFormData } from '../API/Index';

const urlScanAPI = async (props: ScanProps, userCredentials: UserCredentials) => {
  try {
    const formData = createCredentialsFormData(userCredentials);
    let s3url: string = '';
    if (props.source_type === 's3 bucket') {
      if (!props.urlParam?.endsWith('/')) {
        s3url = `${props?.urlParam}/`;
      } else {
        s3url = props?.urlParam;
      }
    }
    if (props.source_type === 's3 bucket') {
      formData.append('source_url', s3url ?? '');
    } else {
      formData.append('source_url', props?.urlParam ?? '');
    }
    formData.append('wiki_query', decodeURIComponent(props?.wikiquery ?? ''));
    formData.append('source_type', props?.source_type ?? '');
    if (props.model != undefined) {
      formData.append('model', props?.model);
    }
    if (props.accessKey?.length) {
      formData.append('aws_access_key_id', props?.accessKey);
    }
    if (props?.secretKey?.length) {
      formData.append('aws_secret_access_key', props?.secretKey);
    }
    if (props?.access_token) {
      formData.append('access_token', props.access_token);
    }
    if (props.crawl_depth != null && props.crawl_depth > 0) {
      formData.append('crawl_depth', String(props.crawl_depth));
    }
    if (props.max_pages != null && props.max_pages > 0) {
      formData.append('max_pages', String(props.max_pages));
    }

    const isCrawl = props.crawl_depth != null && props.crawl_depth > 0;
    const response: ServerResponse = await api.post(`/url/scan`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: isCrawl ? 300000 : 30000,
    });
    return response;
  } catch (error) {
    throw error;
  }
};

export { urlScanAPI };
