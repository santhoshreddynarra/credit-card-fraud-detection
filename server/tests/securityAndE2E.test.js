const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const env = require('../src/config/env');
const mlService = require('../src/services/mlService');
const { createRateLimiter } = require('../src/middleware/rateLimiter');
const { DATASET_FEATURES } = require('../src/utils/constants');

const buildTx = (overrides = {}) => {
  const tx = { Time: 120, Amount: 42.5 };
  for (let i = 1; i <= 28; i += 1) {
    tx[`V${i}`] = i * 0.05;
  }
  return { ...tx, ...overrides };
};

const startExpress = (customApp = app) =>
  new Promise((resolve) => {
    const server = http.createServer(customApp);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

const closeServer = (server) => new Promise((resolve) => server.close(() => resolve()));

test('Security headers, CORS enforcement, modelName validation, and large batch handling', async (t) => {
  const { server, baseUrl } = await startExpress();
  t.after(() => closeServer(server));

  const originalPost = mlService.mlClient.post;
  t.after(() => {
    mlService.mlClient.post = originalPost;
  });

  // 1. Security headers & disabled x-powered-by
  let res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(res.headers.get('x-powered-by'), null);

  // 2. Unapproved CORS origin -> 403
  res = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://untrusted-origin.example.com' }
  });
  assert.equal(res.status, 403);

  // 3. Invalid modelName format -> 400
  res = await fetch(`${baseUrl}/api/models/invalid-model$name/metrics`);
  assert.equal(res.status, 400);

  res = await fetch(`${baseUrl}/api/analytics/models/..%2Fetc/feature-importance`);
  assert.equal(res.status, 400);

  res = await fetch(`${baseUrl}/api/predictions/single`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_name: 'bad/model', ...buildTx() })
  });
  assert.equal(res.status, 400);

  // 4. Permitted large batch (500 rows) passes validation and forwards with batch timeout
  let capturedTimeout = null;
  mlService.mlClient.post = async (url, payload, config = {}) => {
    capturedTimeout = config.timeout;
    return {
      data: {
        model_name: payload.model_name,
        display_name: 'XGBoost Classifier',
        threshold: 0.5,
        total_processed: payload.transactions.length,
        fraud_count: 0,
        legitimate_count: payload.transactions.length,
        fraud_rate: 0,
        risk_level_counts: { LOW: payload.transactions.length, MEDIUM: 0, HIGH: 0 },
        predictions: payload.transactions.map((_, idx) => ({
          row_index: idx,
          prediction: 0,
          is_fraud: false,
          fraud_probability: 0.001,
          risk_level: 'LOW'
        })),
        risk_thresholds_note: 'demo'
      }
    };
  };

  const rows = Array.from({ length: 500 }, (_, i) => buildTx({ Time: i }));
  res = await fetch(`${baseUrl}/api/predictions/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_name: 'xgboost', fileName: '../../evil/path.csv', transactions: rows })
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.total_processed, 500);
  assert.equal(body.data.fileName, 'path.csv');
  assert.equal(capturedTimeout, env.mlServiceBatchTimeoutMs);

  // Invalid threshold -> 400
  res = await fetch(`${baseUrl}/api/predictions/single`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_name: 'xgboost', threshold: 1.2, ...buildTx() })
  });
  assert.equal(res.status, 400);

  // Valid custom threshold forwarded to FastAPI
  let capturedPayload = null;
  mlService.mlClient.post = async (url, payload) => {
    capturedPayload = payload;
    return {
      data: {
        model_name: payload.model_name,
        display_name: 'Random Forest Classifier',
        prediction: 1,
        is_fraud: true,
        fraud_probability: 0.4,
        risk_level: 'MEDIUM',
        threshold: payload.threshold
      }
    };
  };
  res = await fetch(`${baseUrl}/api/predictions/single`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_name: 'random_forest', threshold: 0.35, ...buildTx() })
  });
  assert.equal(res.status, 200);
  assert.equal(capturedPayload.threshold, 0.35);
});

test('Rate limiter middleware enforces maxRequests and returns 429 with Retry-After', async (t) => {
  const express = require('express');
  const testApp = express();
  testApp.use(
    '/limited',
    createRateLimiter({ windowMs: 10000, maxRequests: 2, keyPrefix: 'test-rl' }),
    (req, res) => res.json({ ok: true })
  );

  const { server, baseUrl } = await startExpress(testApp);
  t.after(() => closeServer(server));

  const r1 = await fetch(`${baseUrl}/limited`);
  const r2 = await fetch(`${baseUrl}/limited`);
  const r3 = await fetch(`${baseUrl}/limited`);

  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r3.status, 429);
  assert.ok(Number(r3.headers.get('retry-after')) >= 1);
  assert.equal(r3.headers.get('x-ratelimit-remaining'), '0');
});

test('Explicit CORS origin allowlist, OPTIONS preflight methods/headers, and production ML URL guard', async (t) => {
  const prodOrigins = env.parseAllowedOrigins(
    'https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app/, http://localhost:5173',
    'production'
  );
  assert.equal(prodOrigins.includes('http://localhost:5173'), false);
  assert.equal(
    env.isOriginAllowed(
      'https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app',
      prodOrigins
    ),
    true
  );
  assert.equal(env.isOriginAllowed('https://client-taupe-seven-57.vercel.app', prodOrigins, 'production'), true);
  assert.equal(
    env.isOriginAllowed(
      'https://client-o149ea0fw-santhoshreddynarra45-3425s-projects.vercel.app',
      prodOrigins,
      'production'
    ),
    true
  );
  assert.equal(
    env.isOriginAllowed(
      'https://client-nssix9ceu-santhoshreddynarra45-3425s-projects.vercel.app',
      prodOrigins,
      'production'
    ),
    true
  );
  assert.equal(
    env.isOriginAllowed(
      'https://client-abc123xyz-santhoshreddynarra45-3425s-projects.vercel.app',
      prodOrigins,
      'production'
    ),
    true
  );
  assert.equal(env.isOriginAllowed('https://evil.vercel.app', prodOrigins, 'production'), false);
  assert.equal(
    env.isOriginAllowed('https://client-abc123xyz-otherteam.vercel.app', prodOrigins, 'production'),
    false
  );

  // Verify OPTIONS preflight returns 204 and GET returns exact single Access-Control-Allow-Origin
  const origAllowed = env.allowedOrigins;
  env.allowedOrigins.push('https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app');
  const { server, baseUrl } = await startExpress();
  t.after(async () => {
    const idx = env.allowedOrigins.indexOf(
      'https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app'
    );
    if (idx >= 0) env.allowedOrigins.splice(idx, 1);
    await closeServer(server);
  });

  const targetOrigin = 'https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app';
  const preflight = await fetch(`${baseUrl}/api/health`, {
    method: 'OPTIONS',
    headers: {
      Origin: targetOrigin,
      'Access-Control-Request-Method': 'PATCH',
      'Access-Control-Request-Headers': 'Content-Type, Authorization'
    }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), targetOrigin);
  assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
  assert.match(preflight.headers.get('access-control-allow-methods') || '', /GET,POST,PUT,PATCH,DELETE,OPTIONS/);
  assert.match(preflight.headers.get('access-control-allow-headers') || '', /Content-Type,Authorization/i);

  const getRes = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: targetOrigin }
  });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('access-control-allow-origin'), targetOrigin);

  const prodMissingMl = env.resolveMlServiceConfig('', 'production');
  assert.equal(prodMissingMl.configured, false);
  const prodLocalMl = env.resolveMlServiceConfig('http://localhost:5000', 'production');
  assert.equal(prodLocalMl.configured, false);
  const prodValidMl = env.resolveMlServiceConfig('https://fraudshield-ml.onrender.com/', 'production');
  assert.equal(prodValidMl.configured, true);
  assert.equal(prodValidMl.url, 'https://fraudshield-ml.onrender.com');

  const origConfigured = env.mlServiceConfigured;
  const origUrl = env.mlServiceUrl;
  const origErr = env.mlServiceConfigError;
  t.after(() => {
    env.mlServiceConfigured = origConfigured;
    env.mlServiceUrl = origUrl;
    env.mlServiceConfigError = origErr;
  });

  env.mlServiceConfigured = false;
  env.mlServiceUrl = '';
  env.mlServiceConfigError = 'ML_SERVICE_URL is not configured in production.';
  const health = await mlService.checkMlHealth();
  assert.equal(health.status, 'not_configured');
  assert.equal(health.configured, false);

  // Verify incompatible upstream ML health contract (e.g. legacy Flask service) is caught honestly
  const originalGet = mlService.mlClient.get;
  t.after(() => {
    mlService.mlClient.get = originalGet;
  });
  env.mlServiceConfigured = true;
  env.mlServiceUrl = 'https://legacy-service.example.com';

  mlService.mlClient.get = async () => ({
    data: { status: 'healthy', model_loaded: true, feature_count: 30 }
  });
  const incompatibleHealth = await mlService.checkMlHealth();
  assert.equal(incompatibleHealth.status, 'incompatible');

  // Express /api/health readiness distinguishes reachable incompatible ML from ready ML
  let apiHealth = await fetch(`${baseUrl}/api/health`);
  let apiHealthBody = await apiHealth.json();
  assert.equal(apiHealth.status, 200);
  assert.equal(apiHealthBody.readiness.expressReachable, true);
  assert.equal(apiHealthBody.readiness.mlReachable, true);
  assert.equal(apiHealthBody.readiness.mlServiceCompatible, false);
  assert.equal(apiHealthBody.readiness.modelsLoaded, false);

  mlService.mlClient.get = async () => ({
    data: { service: 'fraudshield-ml-service', models_loaded: false, available_models: [] }
  });
  const degradedHealth = await mlService.checkMlHealth();
  assert.equal(degradedHealth.status, 'degraded');

  apiHealth = await fetch(`${baseUrl}/api/health`);
  apiHealthBody = await apiHealth.json();
  assert.equal(apiHealthBody.readiness.mlReachable, true);
  assert.equal(apiHealthBody.readiness.mlServiceCompatible, true);
  assert.equal(apiHealthBody.readiness.modelsLoaded, false);

  mlService.mlClient.get = async () => ({
    data: { service: 'fraudshield-ml-service', models_loaded: true, available_models: ['xgboost'] }
  });
  const validHealth = await mlService.checkMlHealth();
  assert.equal(validHealth.status, 'connected');

  apiHealth = await fetch(`${baseUrl}/api/health`);
  apiHealthBody = await apiHealth.json();
  assert.equal(apiHealthBody.readiness.modelsLoaded, true);
  assert.equal(apiHealthBody.readiness.availableModelsCount, 1);
});
