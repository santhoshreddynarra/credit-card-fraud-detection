const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseAllowedOrigins = (rawClientUrl) => {
  const defaults = ['http://localhost:5173', 'http://127.0.0.1:5173'];
  if (!rawClientUrl) {
    return defaults;
  }

  const configured = rawClientUrl
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return Array.from(new Set([...configured, ...defaults]));
};

const env = {
  port: Number(process.env.PORT) || 8000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  mlServiceUrl: (process.env.ML_SERVICE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, ''),
  mlServiceTimeoutMs: Number(process.env.ML_SERVICE_TIMEOUT_MS) || 15000,
  allowedOrigins: parseAllowedOrigins(process.env.CLIENT_URL)
};

module.exports = env;
