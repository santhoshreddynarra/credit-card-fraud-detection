const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const LOCALHOST_URL_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i;
const VERCEL_PROJECT_PREVIEW_ORIGIN_REGEX =
  /^https:\/\/client-[a-z0-9-]+-santhoshreddynarra45-3425s-projects\.vercel\.app$/i;
const nodeEnv = process.env.NODE_ENV || 'development';

const PRODUCTION_FRONTEND_ORIGINS = [
  'https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app',
  'https://client-taupe-seven-57.vercel.app',
  'https://client-santhoshreddynarra45-3425s-projects.vercel.app',
  'https://client-git-main-santhoshreddynarra45-3425s-projects.vercel.app'
];

const DEV_FRONTEND_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

const isLocalhostUrl = (url) => LOCALHOST_URL_REGEX.test(String(url || '').trim());

const parseAllowedOrigins = (rawClientUrl, environment) => {
  const configured = (rawClientUrl || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (environment === 'production') {
    const safeConfigured = configured.filter((origin) => !isLocalhostUrl(origin));
    return Array.from(new Set([...PRODUCTION_FRONTEND_ORIGINS, ...safeConfigured]));
  }

  return Array.from(new Set([...configured, ...DEV_FRONTEND_ORIGINS]));
};

const isOriginAllowed = (origin, allowedOrigins = [], environment = nodeEnv) => {
  if (!origin) return true;
  const normalized = String(origin).trim().replace(/\/+$/, '');
  if (allowedOrigins.includes(normalized)) {
    return true;
  }
  if (environment === 'production' && VERCEL_PROJECT_PREVIEW_ORIGIN_REGEX.test(normalized)) {
    return true;
  }
  return false;
};

const resolveMlServiceConfig = (rawUrl, environment) => {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  const allowLocalInProd = process.env.ALLOW_LOCAL_ML_IN_PROD === 'true';

  if (environment === 'production' && !allowLocalInProd) {
    if (!trimmed) {
      return {
        url: '',
        configured: false,
        error: 'ML_SERVICE_URL is not configured in production.'
      };
    }
    if (isLocalhostUrl(trimmed)) {
      return {
        url: '',
        configured: false,
        error: 'ML_SERVICE_URL cannot point to localhost in production.'
      };
    }
    return { url: trimmed, configured: true, error: null };
  }

  return {
    url: trimmed || 'http://127.0.0.1:5000',
    configured: true,
    error: null
  };
};

const mlConfig = resolveMlServiceConfig(process.env.ML_SERVICE_URL, nodeEnv);

const env = {
  host: (process.env.HOST || '0.0.0.0').trim(),
  port: Number(process.env.PORT) || 8000,
  nodeEnv,
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  mongoServerSelectionTimeoutMs: Number(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS) || 5000,
  mongoReconnectIntervalMs: Number(process.env.MONGODB_RECONNECT_INTERVAL_MS) || 15000,
  mlServiceUrl: mlConfig.url,
  mlServiceConfigured: mlConfig.configured,
  mlServiceConfigError: mlConfig.error,
  mlServiceTimeoutMs: Number(process.env.ML_SERVICE_TIMEOUT_MS) || 60000,
  mlServiceBatchTimeoutMs: Number(process.env.ML_SERVICE_BATCH_TIMEOUT_MS) || 90000,
  mlServiceApiKey: (process.env.ML_SERVICE_API_KEY || '').trim(),
  allowedOrigins: parseAllowedOrigins(process.env.CLIENT_URL, nodeEnv),
  predictRateLimitWindowMs: Number(process.env.PREDICT_RATE_LIMIT_WINDOW_MS) || 60000,
  predictRateLimitMax: Number(process.env.PREDICT_RATE_LIMIT_MAX) || 60,
  batchRateLimitMax: Number(process.env.BATCH_RATE_LIMIT_MAX) || 20,
  PRODUCTION_FRONTEND_ORIGINS,
  DEV_FRONTEND_ORIGINS,
  VERCEL_PROJECT_PREVIEW_ORIGIN_REGEX,
  isOriginAllowed,
  isLocalhostUrl,
  parseAllowedOrigins,
  resolveMlServiceConfig
};

module.exports = env;
