import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import apiClient from '../src/services/api.js';
import {
  fetchDatasetAnalytics,
  fetchModelAnalytics,
  fetchModelConfusionMatrix,
  fetchModelFeatureImportance,
  fetchModelsAnalytics
} from '../src/services/analyticsService.js';

const startStubBackend = () =>
  new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url?.startsWith('/api/analytics/dataset')) {
        res.end(JSON.stringify({ success: true, analytics: { overview: { total_transactions: 284807 } } }));
        return;
      }
      if (req.url === '/api/analytics/models') {
        res.end(JSON.stringify({ success: true, analytics: { total_models: 3, models: [] } }));
        return;
      }
      if (req.url === '/api/analytics/models/xgboost') {
        res.end(JSON.stringify({ success: true, model: { model_name: 'xgboost' } }));
        return;
      }
      if (req.url === '/api/analytics/models/xgboost/confusion-matrix') {
        res.end(JSON.stringify({ success: true, confusionMatrix: { test_confusion_matrix: { tp: 74 } } }));
        return;
      }
      if (req.url?.startsWith('/api/analytics/models/xgboost/feature-importance')) {
        res.end(JSON.stringify({ success: true, featureImportance: { is_tree_model: true, top_features: [] } }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ success: false, message: 'Not found' }));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

const closeServer = (server) => new Promise((resolve) => server.close(() => resolve()));

test('Frontend analyticsService calls Express analytics endpoints accurately', async (t) => {
  const { server, baseUrl } = await startStubBackend();
  const originalBase = apiClient.defaults.baseURL;
  apiClient.defaults.baseURL = baseUrl;

  t.after(async () => {
    apiClient.defaults.baseURL = originalBase;
    await closeServer(server);
  });

  const ds = await fetchDatasetAnalytics('V14');
  assert.equal(ds.analytics.overview.total_transactions, 284807);

  const models = await fetchModelsAnalytics();
  assert.equal(models.analytics.total_models, 3);

  const singleModel = await fetchModelAnalytics('xgboost');
  assert.equal(singleModel.model.model_name, 'xgboost');

  const cm = await fetchModelConfusionMatrix('xgboost');
  assert.equal(cm.confusionMatrix.test_confusion_matrix.tp, 74);

  const fi = await fetchModelFeatureImportance('xgboost', 10);
  assert.equal(fi.featureImportance.is_tree_model, true);
});
