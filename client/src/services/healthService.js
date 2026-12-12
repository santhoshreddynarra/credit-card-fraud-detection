import apiClient from './api';

export const fetchSystemHealth = async () => {
  const response = await apiClient.get('/api/health');
  return response.data;
};

export const fetchPredictionHistory = async (limit = 20) => {
  const response = await apiClient.get(`/api/predictions?limit=${limit}`);
  return response.data;
};
