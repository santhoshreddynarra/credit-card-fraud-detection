import apiClient from './api.js';

export const fetchSystemHealth = async () => {
  const response = await apiClient.get('/api/health');
  return response.data;
};
