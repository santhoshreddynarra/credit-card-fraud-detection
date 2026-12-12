const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const axios = require('axios');

const app = require('../src/app');
const mlService = require('../src/services/mlService');

const buildSampleTransaction = (overrides = {}) => {
  const tx = { Time: 406, Amount: 0 };
  for (let i = 1; i <= 28; i += 1) {
    tx[`V${i}`] = i % 2 === 0 ? 0.5 : -0.5;
  }
  return { ...tx, ...overrides };
};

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

test('Express routes validate inputs and map ML service errors accurately', async (t) => {
  const { server, baseUrl } = await startExpressOnRandomPort();
  t.after(() => closeServer(server));

  const originalMlClientPost = mlService.mlClient.post;
  const originalMlClientGet = mlService.mlClient.get;
  t.after(() => {
    mlService.mlClient.post = originalMlClientPost;
    mlService.mlClient.get = originalMlClientGet;
  });

  // 1. Missing model_name -> 400
  let res = await fetch(`${baseUrl}/api/predictions/single`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildSampleTransaction())
  });
  assert.equal(res.status, 400);
  let body = await res.json();
  assert.equal(body.success, false);

  // 2. Missing feature in batch row -> 400
  const invalidRow = buildSampleTransaction();
  delete invalidRow.V14;
  res = await fetch(`${baseUrl}/api/predictions/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_name: 'xgboost', transactions: [invalidRow] })
  });
  assert.equal(res.status, 400);
  body = await res.json();
  assert.equal(body.success, false);
  assert.match(body.message, /V14/);

  // 3. Malformed JSON -> 400
  res = await fetch(`${baseUrl}/api/predictions/single`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{invalid-json'
  });
  assert.equal(res.status, 400);

  // 4. ML service unreachable -> 503
  mlService.mlClient.get = async () => {
    const err = new Error('connect ECONNREFUSED');
    err.code = 'ECONNREFUSED';
    throw err;
  };
  res = await fetch(`${baseUrl}/api/models`);
  assert.equal(res.status, 503);
  body = await res.json();
  assert.equal(body.success, false);
  assert.match(body.message, /unavailable/i);

  // 5. ML service timeout -> 504
  mlService.mlClient.post = async () => {
    const err = new Error('timeout of 15000ms exceeded');
    err.code = 'ECONNABORTED';
    throw err;
  };
  res = await fetch(`${baseUrl}/api/predictions/single`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_name: 'xgboost', ...buildSampleTransaction() })
  });
  assert.equal(res.status, 504);
  body = await res.json();
  assert.match(body.message, /timed out/i);

  // 6. Unknown model from FastAPI -> 404
  mlService.mlClient.get = async () => {
    const err = new Error('Not Found');
    err.response = { status: 404, data: { detail: "Model 'bad_model' is not available." } };
    throw err;
  };
  res = await fetch(`${baseUrl}/api/models/bad_model/metrics`);
  assert.equal(res.status, 404);
  body = await res.json();
  assert.match(body.message, /not available/);

  // 7. Missing/corrupted artifact from FastAPI -> 503
  mlService.mlClient.get = async () => {
    const err = new Error('Service Unavailable');
    err.response = { status: 503, data: { detail: "Model 'broken' could not be loaded." } };
    throw err;
  };
  res = await fetch(`${baseUrl}/api/models/broken/metrics`);
  assert.equal(res.status, 503);
});
