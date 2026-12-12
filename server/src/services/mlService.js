const axios = require('axios');
const env = require('../config/env');

const mlClient = axios.create({
  baseURL: env.mlServiceUrl,
  timeout: env.mlServiceTimeoutMs,
  headers: {
    'Content-Type': 'application/json'
  }
});

/**
 * Probes the FastAPI ML service health endpoint.
 * Never throws; returns structured connectivity status for /api/health.
 */
const checkMlHealth = async () => {
  try {
    const response = await mlClient.get('/health');
    return {
      status: 'connected',
      url: env.mlServiceUrl,
      details: response.data
    };
  } catch (error) {
    const reason = error.response
      ? `HTTP ${error.response.status}`
      : error.code || error.message;

    return {
      status: 'unreachable',
      url: env.mlServiceUrl,
      error: reason
    };
  }
};

module.exports = {
  mlClient,
  checkMlHealth
};
