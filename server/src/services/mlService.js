const axios = require('axios');
const env = require('../config/env');

const mlClient = axios.create({
  baseURL: env.mlServiceUrl,
  timeout: env.mlServiceTimeoutMs,
  headers: {
    'Content-Type': 'application/json'
  }
});

const extractFastApiMessage = (data, fallback) => {
  if (!data) return fallback;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail) && data.detail.length > 0) {
    return data.detail
      .map((item) => {
        const loc = Array.isArray(item.loc) ? item.loc.join('.') : 'input';
        return `${loc}: ${item.msg}`;
      })
      .join('; ');
  }
  return data.message || data.error || fallback;
};

const translateMlError = (error, defaultContext) => {
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    const err = new Error('ML service request timed out.');
    err.statusCode = 504;
    return err;
  }

  if (!error.response) {
    const err = new Error('ML service is currently unavailable.');
    err.statusCode = 503;
    return err;
  }

  const { status, data } = error.response;
  const message = extractFastApiMessage(data, defaultContext);
  const err = new Error(message);

  if (status === 422 || status === 400) {
    err.statusCode = 400;
  } else if (status === 404) {
    err.statusCode = 404;
  } else if (status === 503) {
    err.statusCode = 503;
  } else if (status >= 500) {
    err.statusCode = 502;
  } else {
    err.statusCode = status;
  }

  return err;
};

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

const listModels = async () => {
  try {
    const response = await mlClient.get('/models');
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Failed to retrieve available ML models.');
  }
};

const getModelMetrics = async (modelName) => {
  try {
    const response = await mlClient.get(`/models/${encodeURIComponent(modelName)}/metrics`);
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve metrics for model '${modelName}'.`);
  }
};

const predictSingle = async (payload) => {
  try {
    const response = await mlClient.post('/predict', payload);
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Single transaction prediction failed.');
  }
};

const predictBatch = async (payload) => {
  try {
    const response = await mlClient.post('/predict/batch', payload);
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Batch transaction prediction failed.');
  }
};

const getSampleTransaction = async (sampleType, index = null) => {
  try {
    const params = index !== null && index !== undefined ? { index } : {};
    const response = await mlClient.get(`/samples/${encodeURIComponent(sampleType)}`, { params });
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve '${sampleType}' sample transaction.`);
  }
};

module.exports = {
  mlClient,
  checkMlHealth,
  listModels,
  getModelMetrics,
  predictSingle,
  predictBatch,
  getSampleTransaction
};
