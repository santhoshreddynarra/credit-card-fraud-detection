import apiClient from './api.js';

export const fetchPredictionHistory = async (limit = 25, sourceType = '') => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (sourceType === 'single' || sourceType === 'batch') {
    params.set('sourceType', sourceType);
  }
  const response = await apiClient.get(`/api/predictions?${params.toString()}`);
  return response.data;
};

export const fetchSampleTransaction = async (sampleType, index = null) => {
  const query = index !== null && index !== undefined ? `?index=${index}` : '';
  const response = await apiClient.get(
    `/api/predictions/samples/${encodeURIComponent(sampleType)}${query}`
  );
  return response.data;
};

export const submitSinglePrediction = async (modelName, features, submissionId = null) => {
  const headers = submissionId ? { 'X-Submission-Id': submissionId } : {};
  const response = await apiClient.post(
    '/api/predictions/single',
    {
      model_name: modelName,
      ...features
    },
    { headers }
  );
  return response.data;
};

export const submitBatchPrediction = async (
  modelName,
  { transactions = null, csvText = null, fileName = null, fileSizeBytes = null },
  submissionId = null
) => {
  const headers = submissionId ? { 'X-Submission-Id': submissionId } : {};
  const body = {
    model_name: modelName,
    ...(fileName ? { fileName } : {}),
    ...(typeof fileSizeBytes === 'number' ? { fileSizeBytes } : {}),
    ...(csvText !== null ? { csvText } : { transactions })
  };
  const response = await apiClient.post('/api/predictions/batch', body, {
    headers,
    timeout: 60000
  });
  return response.data;
};
