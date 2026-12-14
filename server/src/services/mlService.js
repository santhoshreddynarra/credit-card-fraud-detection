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

const summarizeNonJsonBody = (raw) => {
  const plain = String(raw || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain ? plain.slice(0, 140) : 'Empty response body';
};

const extractFastApiMessage = (data, fallback, status = null, endpointPath = '') => {
  if (!data) {
    return status ? `${fallback} (Upstream HTTP ${status})` : fallback;
  }
  if (typeof data === 'string') {
    const snippet = summarizeNonJsonBody(data);
    const routeHint = endpointPath ? ` on ${endpointPath}` : '';
    return `${fallback} Upstream ML service returned non-JSON HTTP ${status || 'error'}${routeHint} ("${snippet}"). Verify ML_SERVICE_URL points to FraudShield FastAPI ml-service.`;
  }
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail) && data.detail.length > 0) {
    return data.detail
      .map((item) => {
        const loc = Array.isArray(item.loc) ? item.loc.join('.') : 'input';
        return `${loc}: ${item.msg}`;
      })
      .join('; ');
  }
  return data.message || data.error || (status ? `${fallback} (Upstream HTTP ${status})` : fallback);
};

const translateMlError = (error, defaultContext, endpointPath = '') => {
  if (error.statusCode === 503 && error.message) {
    return error;
  }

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
  const isHtmlPayload = typeof data === 'string' && /<html|<!doctype/i.test(data);
  const message = extractFastApiMessage(data, defaultContext, status, endpointPath);
  const err = new Error(message);
  err.upstreamStatus = status;

  if (status === 422 || status === 400) {
    err.statusCode = 400;
  } else if (status === 401 || status === 403) {
    err.statusCode = 502;
    err.message = 'Express gateway failed authentication with internal ML service.';
  } else if (status === 404) {
    err.statusCode = isHtmlPayload ? 502 : 404;
  } else if (status === 503) {
    err.statusCode = 503;
  } else if (status >= 500) {
    err.statusCode = 502;
  } else {
    err.statusCode = status;
  }

  console.warn(`[MLService] Upstream ${endpointPath || 'request'} failed (HTTP ${status}): ${err.message}`);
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
    const details = response.data;
    const isFraudShieldFastApi =
      Boolean(details && typeof details === 'object') &&
      details.service === 'fraudshield-ml-service' &&
      typeof details.models_loaded === 'boolean' &&
      Array.isArray(details.available_models);

    if (!isFraudShieldFastApi) {
      return {
        status: 'incompatible',
        configured: true,
        url: env.mlServiceUrl,
        error:
          'Upstream service at ML_SERVICE_URL does not match FraudShield FastAPI ml-service (/health contract mismatch). Update ML_SERVICE_URL on Render.',
        details
      };
    }

    if (!details.models_loaded || details.available_models.length === 0) {
      return {
        status: 'degraded',
        configured: true,
        url: env.mlServiceUrl,
        error: 'FastAPI ML service is reachable, but zero trained model artifacts are loaded.',
        details
      };
    }

    return {
      status: 'connected',
      configured: true,
      url: env.mlServiceUrl,
      details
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
    throw translateMlError(error, 'Failed to retrieve available ML models.', 'GET /models');
  }
};

const getModelMetrics = async (modelName) => {
  assertMlConfigured();
  const path = `/models/${encodeURIComponent(modelName)}/metrics`;
  try {
    const response = await mlClient.get(path);
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve metrics for model '${modelName}'.`, `GET ${path}`);
  }
};

const predictSingle = async (payload) => {
  assertMlConfigured();
  try {
    const response = await mlClient.post('/predict', payload);
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Single transaction prediction failed.', 'POST /predict');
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
    throw translateMlError(error, 'Batch transaction prediction failed.', 'POST /predict/batch');
  }
};

const getSampleTransaction = async (sampleType, index = null) => {
  assertMlConfigured();
  const path = `/samples/${encodeURIComponent(sampleType)}`;
  try {
    const params = index !== null && index !== undefined ? { index } : {};
    const response = await mlClient.get(path, { params });
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve '${sampleType}' sample transaction.`, `GET ${path}`);
  }
};

const getDatasetAnalytics = async (feature = 'V14') => {
  assertMlConfigured();
  try {
    const response = await mlClient.get('/analytics/dataset', { params: { feature } });
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Failed to retrieve dataset analytics.', 'GET /analytics/dataset');
  }
};

const getModelsAnalytics = async () => {
  assertMlConfigured();
  try {
    const response = await mlClient.get('/analytics/models');
    return response.data;
  } catch (error) {
    throw translateMlError(error, 'Failed to retrieve model comparison analytics.', 'GET /analytics/models');
  }
};

const getModelAnalytics = async (modelName) => {
  assertMlConfigured();
  const path = `/analytics/models/${encodeURIComponent(modelName)}`;
  try {
    const response = await mlClient.get(path);
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve analytics for model '${modelName}'.`, `GET ${path}`);
  }
};

const getModelConfusionMatrix = async (modelName) => {
  assertMlConfigured();
  const path = `/analytics/models/${encodeURIComponent(modelName)}/confusion-matrix`;
  try {
    const response = await mlClient.get(path);
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve confusion matrix for model '${modelName}'.`, `GET ${path}`);
  }
};

const getModelFeatureImportance = async (modelName, topN = 15) => {
  assertMlConfigured();
  const path = `/analytics/models/${encodeURIComponent(modelName)}/feature-importance`;
  try {
    const response = await mlClient.get(path, { params: { top_n: topN } });
    return response.data;
  } catch (error) {
    throw translateMlError(error, `Failed to retrieve feature importance for model '${modelName}'.`, `GET ${path}`);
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
