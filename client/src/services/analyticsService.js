import apiClient from './api.js';

export const fetchDatasetAnalytics = async (feature = 'V14') => {
  const response = await apiClient.get('/api/analytics/dataset', {
    params: { feature }
  });
  return response.data;
};

export const fetchModelsAnalytics = async () => {
  const response = await apiClient.get('/api/analytics/models');
  return response.data;
};

export const fetchModelAnalytics = async (modelName) => {
  const response = await apiClient.get(`/api/analytics/models/${encodeURIComponent(modelName)}`);
  return response.data;
};

export const fetchModelConfusionMatrix = async (modelName) => {
  const response = await apiClient.get(
    `/api/analytics/models/${encodeURIComponent(modelName)}/confusion-matrix`
  );
  return response.data;
};

export const fetchModelFeatureImportance = async (modelName, topN = 15) => {
  const response = await apiClient.get(
    `/api/analytics/models/${encodeURIComponent(modelName)}/feature-importance`,
    { params: { top_n: topN } }
  );
  return response.data;
};
