import apiClient from './api.js';

export const fetchModels = async () => {
  const response = await apiClient.get('/api/models');
  return response.data;
};

export const fetchModelMetrics = async (modelName) => {
  const response = await apiClient.get(`/api/models/${encodeURIComponent(modelName)}/metrics`);
  return response.data;
};
