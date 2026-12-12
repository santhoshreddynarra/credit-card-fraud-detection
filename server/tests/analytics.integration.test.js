const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const mlService = require('../src/services/mlService');

const startExpressOnRandomPort = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

const closeServer = (server) =>
  new Promise((resolve) => {
    server.close(() => resolve());
  });

test('Express analytics endpoints proxy FastAPI analytics and handle validation/errors', async (t) => {
  const { server, baseUrl } = await startExpressOnRandomPort();
  t.after(() => closeServer(server));

  const originalMlClientGet = mlService.mlClient.get;
  t.after(() => {
    mlService.mlClient.get = originalMlClientGet;
  });

  mlService.mlClient.get = async (url, config = {}) => {
    if (url === '/analytics/dataset') {
      return {
        data: {
          overview: { total_transactions: 284807 },
          selected_feature_distribution: { feature: config.params?.feature || 'V14', bins: [] }
        }
      };
    }
    if (url === '/analytics/models') {
      return { data: { total_models: 3, models: [] } };
    }
    if (url === '/analytics/models/xgboost') {
      return { data: { model_name: 'xgboost', roc_curve: [] } };
    }
    if (url === '/analytics/models/xgboost/confusion-matrix') {
      return { data: { model_name: 'xgboost', test_confusion_matrix: { tp: 74, fn: 21 } } };
    }
    if (url === '/analytics/models/xgboost/feature-importance') {
      return { data: { model_name: 'xgboost', top_features: [{ feature: 'V14' }] } };
    }
    const err = new Error('Not found');
    err.response = { status: 404, data: { detail: 'Model not found' } };
    throw err;
  };

  let res = await fetch(`${baseUrl}/api/analytics/dataset?feature=V12`);
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.analytics.overview.total_transactions, 284807);
  assert.equal(body.analytics.selected_feature_distribution.feature, 'V12');

  res = await fetch(`${baseUrl}/api/analytics/models`);
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.analytics.total_models, 3);

  res = await fetch(`${baseUrl}/api/analytics/models/xgboost`);
  assert.equal(res.status, 200);

  res = await fetch(`${baseUrl}/api/analytics/models/xgboost/confusion-matrix`);
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.confusionMatrix.test_confusion_matrix.tp, 74);

  res = await fetch(`${baseUrl}/api/analytics/models/xgboost/feature-importance?top_n=10`);
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.featureImportance.top_features[0].feature, 'V14');

  // Invalid top_n -> 400
  res = await fetch(`${baseUrl}/api/analytics/models/xgboost/feature-importance?top_n=99`);
  assert.equal(res.status, 400);

  // Unknown model -> 404
  res = await fetch(`${baseUrl}/api/analytics/models/unknown/confusion-matrix`);
  assert.equal(res.status, 404);

  // ML unreachable -> 503
  mlService.mlClient.get = async () => {
    const err = new Error('connect ECONNREFUSED');
    err.code = 'ECONNREFUSED';
    throw err;
  };
  res = await fetch(`${baseUrl}/api/analytics/dataset`);
  assert.equal(res.status, 503);
});
