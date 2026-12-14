import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import apiClient, { formatApiErrorMessage, resolveApiConfig } from '../src/services/api.js';
import { fetchSystemHealth } from '../src/services/healthService.js';
import { fetchModelMetrics, fetchModels } from '../src/services/modelService.js';
import {
  fetchPredictionHistory,
  fetchSampleTransaction,
  submitBatchPrediction,
  submitSinglePrediction
} from '../src/services/predictionService.js';
import { REQUIRED_TRANSACTION_FEATURES } from '../src/utils/transactionSchema.js';

const makeFeatures = () => {
  const f = {};
  REQUIRED_TRANSACTION_FEATURES.forEach((col, i) => {
    f[col] = i * 0.25;
  });
  return f;
};

const startStubBackend = () =>
  new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let rawBody = '';
      req.on('data', (chunk) => {
        rawBody += chunk;
      });
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');

        if (req.url === '/api/health') {
          res.end(JSON.stringify({ success: true, status: 'ok', mlService: { status: 'connected' } }));
          return;
        }

        if (req.url === '/api/models') {
          res.end(
            JSON.stringify({
              success: true,
              totalModels: 2,
              models: [
                { model_name: 'logistic_regression', display_name: 'Logistic Regression', available: true },
                { model_name: 'xgboost', display_name: 'XGBoost Classifier', available: true }
              ],
              loadErrors: { random_forest: 'Simulated missing artifact' }
            })
          );
          return;
        }

        if (req.url === '/api/models/xgboost/metrics') {
          res.end(
            JSON.stringify({
              success: true,
              model: {
                model_name: 'xgboost',
                display_name: 'XGBoost Classifier',
                metrics: { test_metrics: { pr_auc: 0.829049 } }
              }
            })
          );
          return;
        }

        if (req.url === '/api/predictions/samples/legitimate') {
          res.end(
            JSON.stringify({
              success: true,
              sample: {
                sample_type: 'legitimate',
                sample_index: 0,
                total_available: 10,
                class_excluded: true,
                features: makeFeatures()
              }
            })
          );
          return;
        }

        if (req.url === '/api/predictions/single' && req.method === 'POST') {
          const parsed = JSON.parse(rawBody);
          res.end(
            JSON.stringify({
              success: true,
              data: {
                model_name: parsed.model_name,
                prediction: 0,
                is_fraud: false,
                fraud_probability: 0.02,
                risk_level: 'LOW',
                threshold: parsed.threshold ?? 0.5,
                submissionHeader: req.headers['x-submission-id'] || null
              }
            })
          );
          return;
        }

        if (req.url === '/api/predictions/batch' && req.method === 'POST') {
          const parsed = JSON.parse(rawBody);
          res.end(
            JSON.stringify({
              success: true,
              data: {
                model_name: parsed.model_name,
                total_processed: parsed.transactions.length,
                fraud_count: 0,
                legitimate_count: parsed.transactions.length,
                fraud_rate: 0,
                predictions: parsed.transactions.map((_, idx) => ({
                  row_index: idx,
                  prediction: 0,
                  is_fraud: false,
                  fraud_probability: 0.01,
                  risk_level: 'LOW'
                }))
              }
            })
          );
          return;
        }

        if (req.url?.startsWith('/api/predictions')) {
          res.end(JSON.stringify({ success: true, data: [], total: 0 }));
          return;
        }

        res.statusCode = 404;
        res.end(JSON.stringify({ success: false, message: 'Not found' }));
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

const closeServer = (server) => new Promise((resolve) => server.close(() => resolve()));

test('Frontend API service modules integrate with Express endpoints and propagate errors', async (t) => {
  const { server, baseUrl } = await startStubBackend();
  const originalBaseUrl = apiClient.defaults.baseURL;
  apiClient.defaults.baseURL = baseUrl;

  t.after(async () => {
    apiClient.defaults.baseURL = originalBaseUrl;
    await closeServer(server);
  });

  const health = await fetchSystemHealth();
  assert.equal(health.status, 'ok');
  assert.equal(health.mlService.status, 'connected');

  const modelsRes = await fetchModels();
  assert.equal(modelsRes.totalModels, 2);
  assert.equal(modelsRes.models[1].model_name, 'xgboost');
  assert.equal(modelsRes.loadErrors.random_forest, 'Simulated missing artifact');

  const metricsRes = await fetchModelMetrics('xgboost');
  assert.equal(metricsRes.model.model_name, 'xgboost');
  assert.equal(metricsRes.model.metrics.test_metrics.pr_auc, 0.829049);

  const sampleRes = await fetchSampleTransaction('legitimate');
  assert.equal(sampleRes.sample.class_excluded, true);

  const singleRes = await submitSinglePrediction('xgboost', makeFeatures(), 'sub-123');
  assert.equal(singleRes.data.model_name, 'xgboost');
  assert.equal(singleRes.data.threshold, 0.5);
  assert.equal(singleRes.data.submissionHeader, 'sub-123');

  const customThrRes = await submitSinglePrediction('random_forest', makeFeatures(), 'sub-124', 0.35);
  assert.equal(customThrRes.data.threshold, 0.35);
  assert.ok(apiClient.defaults.timeout >= 75000);

  const batchRes = await submitBatchPrediction(
    'xgboost',
    { fileName: 'test.csv', fileSizeBytes: 256, transactions: [makeFeatures(), makeFeatures()] },
    'sub-456'
  );
  assert.equal(batchRes.data.total_processed, 2);

  const historyRes = await fetchPredictionHistory(10, 'batch');
  assert.deepEqual(historyRes.data, []);

  await assert.rejects(() => fetchModelMetrics('unknown_model'), (err) => {
    assert.equal(err.response?.status, 404);
    return true;
  });
});

test('Production API configuration uses deployed backend, rejects localhost, and formats Network Error clearly', () => {
  const defaultProd = resolveApiConfig({ rawEnvUrl: '', isProduction: true });
  assert.equal(defaultProd.baseUrl, 'https://credit-card-fraud-backend-rx3j.onrender.com');
  assert.equal(defaultProd.configError, null);

  const localhostProd = resolveApiConfig({
    rawEnvUrl: 'http://localhost:8000',
    isProduction: true
  });
  assert.equal(localhostProd.baseUrl, '');
  assert.match(localhostProd.configError, /localhost/i);

  const mixedContent = resolveApiConfig({
    rawEnvUrl: 'http://example-backend.onrender.com',
    isProduction: true,
    pageProtocol: 'https:'
  });
  assert.match(mixedContent.configError, /mixed-content/i);

  const validProd = resolveApiConfig({
    rawEnvUrl: 'https://credit-card-fraud-backend-rx3j.onrender.com/',
    isProduction: true,
    pageProtocol: 'https:'
  });
  assert.equal(validProd.baseUrl, 'https://credit-card-fraud-backend-rx3j.onrender.com');
  assert.equal(validProd.configError, null);

  const corsMsg = formatApiErrorMessage(
    { message: 'Network Error' },
    'https://credit-card-fraud-backend-rx3j.onrender.com'
  );
  assert.match(corsMsg, /CORS|unreachable/i);
  assert.equal(corsMsg === 'Network Error', false);

  const timeoutMsg = formatApiErrorMessage(
    { code: 'ECONNABORTED', message: 'timeout of 45000ms exceeded' },
    'https://credit-card-fraud-backend-rx3j.onrender.com'
  );
  assert.match(timeoutMsg, /timed out|cold start/i);
});
