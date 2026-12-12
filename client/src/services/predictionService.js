import apiClient from './api.js';

export const fetchPredictionHistory = async (limit = 25) => {
  const response = await apiClient.get(`/api/predictions?limit=${limit}`);
  return response.data;
};
