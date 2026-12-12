const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';

const parseAllowedOrigins = (rawClientUrl, environment) => {
  const devDefaults = ['http://localhost:5173', 'http://127.0.0.1:5173'];
  const configured = (rawClientUrl || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (environment === 'production') {
    return Array.from(new Set(configured));
  }

  return Array.from(new Set([...configured, ...devDefaults]));
};

const env = {
  port: Number(process.env.PORT) || 8000,
  nodeEnv,
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  mongoServerSelectionTimeoutMs: Number(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS) || 5000,
  mongoReconnectIntervalMs: Number(process.env.MONGODB_RECONNECT_INTERVAL_MS) || 15000,
  mlServiceUrl: (process.env.ML_SERVICE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, ''),
  mlServiceTimeoutMs: Number(process.env.ML_SERVICE_TIMEOUT_MS) || 15000,
  mlServiceBatchTimeoutMs: Number(process.env.ML_SERVICE_BATCH_TIMEOUT_MS) || 60000,
  mlServiceApiKey: (process.env.ML_SERVICE_API_KEY || '').trim(),
  allowedOrigins: parseAllowedOrigins(process.env.CLIENT_URL, nodeEnv),
  predictRateLimitWindowMs: Number(process.env.PREDICT_RATE_LIMIT_WINDOW_MS) || 60000,
  predictRateLimitMax: Number(process.env.PREDICT_RATE_LIMIT_MAX) || 60,
  batchRateLimitMax: Number(process.env.BATCH_RATE_LIMIT_MAX) || 20
};

module.exports = env;
