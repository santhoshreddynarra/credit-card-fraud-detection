const axios = require('axios');
const env = require('../config/env');

const defaultHeaders = {
  'Content-Type': 'application/json'
};
if (env.mlServiceApiKey) {
  defaultHeaders['X-Internal-Api-Key'] = env.mlServiceApiKey;
}

const mlClient = axios.create({
  baseURL: env.mlServiceUrl,
  timeout: env.mlServiceTimeoutMs,
  headers: defaultHeaders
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
  } else if (status === 401 || status === 403) {
    err.statusCode = 502;
    err.message = 'Express gateway failed authentication with internal ML service.';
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

const assertMlConfigured = () => {
  if (env.mlServiceConfigured === false || !env.mlServiceUrl) {
    const err = new Error(
      env.mlServiceConfigError || 'ML_SERVICE_URL is not configured for the Express backend.'
    );
    err.statusCode = 503;
    throw err;
  }
};

const checkMlHealth = async () => {
  if (env.mlServiceConfigured === false || !env.mlServiceUrl) {
    return {
      status: 'not_configured',
      configured: false,
      url: null,
      error: env.mlServiceConfigError || 'ML_SERVICE_URL is not configured.'
    };
  }

  try {
    const response = await mlClient.get('/health');
    return {
      status: 'connected',
      configured: true,
      url: env.mlServiceUrl,
      details: response.data
    };
  } catch (error) {
    const reason = error.response
      ? `HTTP ${error.response.status}`
      : error.code || error.message;

    return {
      status: 'unreachable',
      configured: true,
      url: env.mlServiceUrl,
      error: reason
    };
  }
};

const listModels = async () => {
  assertMlConfigured();
  try {
    const response = await mlClient.get('/models');
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Failed to retrieve available ML models.');
  }
};

const getModelMetrics = async (modelName) => {
  assertMlConfigured();
  try {
    const response = await mlClient.get(`/models/${encodeURIComponent(modelName)}/metrics`);
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve metrics for model '${modelName}'.`);
  }
};

const predictSingle = async (payload) => {
  assertMlConfigured();
  try {
    const response = await mlClient.post('/predict', payload);
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Single transaction prediction failed.');
  }
};

const predictBatch = async (payload) => {
  assertMlConfigured();
  try {
    const response = await mlClient.post('/predict/batch', payload, {
      timeout: env.mlServiceBatchTimeoutMs
    });
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Batch transaction prediction failed.');
  }
};

const getSampleTransaction = async (sampleType, index = null) => {
  assertMlConfigured();
  try {
    const params = index !== null && index !== undefined ? { index } : {};
    const response = await mlClient.get(`/samples/${encodeURIComponent(sampleType)}`, { params });
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve '${sampleType}' sample transaction.`);
  }
};

const getDatasetAnalytics = async (feature = 'V14') => {
  assertMlConfigured();
  try {
    const response = await mlClient.get('/analytics/dataset', { params: { feature } });
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Failed to retrieve dataset analytics.');
  }
};

const getModelsAnalytics = async () => {
  assertMlConfigured();
  try {
    const response = await mlClient.get('/analytics/models');
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Failed to retrieve model comparison analytics.');
  }
};

const getModelAnalytics = async (modelName) => {
  assertMlConfigured();
  try {
    const response = await mlClient.get(`/analytics/models/${encodeURIComponent(modelName)}`);
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve analytics for model '${modelName}'.`);
  }
};

const getModelConfusionMatrix = async (modelName) => {
  assertMlConfigured();
  try {
    const response = await mlClient.get(
      `/analytics/models/${encodeURIComponent(modelName)}/confusion-matrix`
    );
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve confusion matrix for model '${modelName}'.`);
  }
};

const getModelFeatureImportance = async (modelName, topN = 15) => {
  assertMlConfigured();
  try {
    const response = await mlClient.get(
      `/analytics/models/${encodeURIComponent(modelName)}/feature-importance`,
      { params: { top_n: topN } }
    );
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve feature importance for model '${modelName}'.`);
  }
};

module.exports = {
  mlClient,
  checkMlHealth,
  listModels,
  getModelMetrics,
  predictSingle,
  predictBatch,
  getSampleTransaction,
  getDatasetAnalytics,
  getModelsAnalytics,
  getModelAnalytics,
  getModelConfusionMatrix,
  getModelFeatureImportance
};
