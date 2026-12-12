const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');

const app = require('../src/app');
const mlService = require('../src/services/mlService');
const { parseAndValidateCsvText } = require('../src/utils/csvParser');
const Prediction = require('../src/models/Prediction');
const BatchUpload = require('../src/models/BatchUpload');
const { DATASET_FEATURES } = require('../src/utils/constants');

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

test('CSV parser validates valid CSV, rejects missing columns, missing cells, and non-numeric cells', () => {
  const header = DATASET_FEATURES.join(',');
  const validRow = DATASET_FEATURES.map(() => '1.25').join(',');
  const parsed = parseAndValidateCsvText(`${header}\n${validRow}`);
  assert.equal(parsed.rowCount, 1);
  assert.equal(parsed.transactions.length, 1);

  const missingColHeader = DATASET_FEATURES.filter((c) => c !== 'V20').join(',');
  const missingColRow = DATASET_FEATURES.filter((c) => c !== 'V20').map(() => '1').join(',');
  assert.throws(
    () => parseAndValidateCsvText(`${missingColHeader}\n${missingColRow}`),
    /missing required column/i
  );

  const missingCellRow = DATASET_FEATURES.map((c) => (c === 'Amount' ? '' : '1')).join(',');
  assert.throws(
    () => parseAndValidateCsvText(`${header}\n${missingCellRow}`),
    (err) => err.statusCode === 400 && err.validationErrors[0].column === 'Amount'
  );

  const badNumRow = DATASET_FEATURES.map((c) => (c === 'V3' ? 'bad_num' : '1')).join(',');
  assert.throws(
    () => parseAndValidateCsvText(`${header}\n${badNumRow}`),
    (err) => err.statusCode === 400 && err.validationErrors[0].column === 'V3'
  );
});

test('Express routes validate inputs, prevent duplicate submissions, persist metadata, and map ML errors', async (t) => {
  const { server, baseUrl } = await startExpressOnRandomPort();
  t.after(() => closeServer(server));

  const originalMlClientPost = mlService.mlClient.post;
  const originalMlClientGet = mlService.mlClient.get;
  const originalPredCreate = Prediction.create;
  const originalBatchCreate = BatchUpload.create;
  const originalBatchUpdate = BatchUpload.findByIdAndUpdate;

  t.after(() => {
    mlService.mlClient.post = originalMlClientPost;
    mlService.mlClient.get = originalMlClientGet;
    Prediction.create = originalPredCreate;
    BatchUpload.create = originalBatchCreate;
    BatchUpload.findByIdAndUpdate = originalBatchUpdate;
    delete mongoose.connection.readyState;
  });

  // 1. Missing model_name -> 400
  let res = await fetch(`${baseUrl}/api/predictions/single`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildSampleTransaction())
  });
  assert.equal(res.status, 400);

  // 2. Missing feature in batch row -> 400
  const invalidRow = buildSampleTransaction();
  delete invalidRow.V14;
  res = await fetch(`${baseUrl}/api/predictions/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_name: 'xgboost', transactions: [invalidRow] })
  });
  assert.equal(res.status, 400);
  let body = await res.json();
  assert.match(body.message, /V14/);

  // 3. Invalid sample type -> 400
  res = await fetch(`${baseUrl}/api/predictions/samples/other`);
  assert.equal(res.status, 400);

  // 4. Malformed JSON -> 400
  res = await fetch(`${baseUrl}/api/predictions/single`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{invalid-json'
  });
  assert.equal(res.status, 400);

  // 5. Batch CSV workflow + MongoDB metadata persistence + duplicate submission prevention
  const savedPredictions = [];
  const savedBatches = [];

  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => 1
  });
  BatchUpload.create = async (doc) => {
    const created = { _id: 'batch-001', ...doc };
    savedBatches.push(created);
    return created;
  };
  BatchUpload.findByIdAndUpdate = async (id, update) => {
    const target = savedBatches.find((b) => b._id === id);
    if (target) Object.assign(target, update);
    return target;
  };
  Prediction.create = async (doc) => {
    const created = { _id: `pred-${savedPredictions.length + 1}`, ...doc };
    savedPredictions.push(created);
    return created;
  };
  mlService.mlClient.post = async (url) => {
    if (url === '/predict/batch') {
      return {
        data: {
          model_name: 'xgboost',
          display_name: 'XGBoost Classifier',
          threshold: 0.5,
          total_processed: 2,
          fraud_count: 1,
          legitimate_count: 1,
          fraud_rate: 0.5,
          risk_level_counts: { LOW: 1, MEDIUM: 0, HIGH: 1 },
          predictions: [
            { row_index: 0, prediction: 0, is_fraud: false, fraud_probability: 0.01, risk_level: 'LOW' },
            { row_index: 1, prediction: 1, is_fraud: true, fraud_probability: 0.99, risk_level: 'HIGH' }
          ],
          risk_thresholds_note: 'demo'
        }
      };
    }
    return {
      data: {
        model_name: 'xgboost',
        display_name: 'XGBoost Classifier',
        prediction: 1,
        is_fraud: true,
        fraud_probability: 0.99,
        risk_level: 'HIGH',
        threshold: 0.5
      }
    };
  };

  const csvHeader = DATASET_FEATURES.join(',');
  const csvRow1 = DATASET_FEATURES.map(() => '0.1').join(',');
  const csvRow2 = DATASET_FEATURES.map(() => '-1.5').join(',');
  res = await fetch(`${baseUrl}/api/predictions/batch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Submission-Id': 'dup-key-1'
    },
    body: JSON.stringify({
      model_name: 'xgboost',
      fileName: 'sample.csv',
      csvText: `${csvHeader}\n${csvRow1}\n${csvRow2}`
    })
  });
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.data.persisted, true);
  assert.equal(body.data.batchId, 'batch-001');
  assert.equal(savedBatches[0].status, 'completed');
  assert.equal(savedPredictions[0].sourceType, 'batch');
  assert.equal(savedPredictions[0].batchSummary.totalProcessed, 2);

  // Repeat identical submission key -> 409 Conflict
  res = await fetch(`${baseUrl}/api/predictions/batch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Submission-Id': 'dup-key-1'
    },
    body: JSON.stringify({
      model_name: 'xgboost',
      fileName: 'sample.csv',
      csvText: `${csvHeader}\n${csvRow1}\n${csvRow2}`
    })
  });
  assert.equal(res.status, 409);

  // Restore prototype readyState before error-mapping tests
  delete mongoose.connection.readyState;

  // 6. ML service unreachable -> 503
  mlService.mlClient.get = async () => {
    const err = new Error('connect ECONNREFUSED');
    err.code = 'ECONNREFUSED';
    throw err;
  };
  res = await fetch(`${baseUrl}/api/models`);
  assert.equal(res.status, 503);

  // 7. ML service timeout -> 504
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

  // 8. Unknown model JSON 404 from FastAPI -> 404 preserving exact detail
  mlService.mlClient.get = async () => {
    const err = new Error('Not Found');
    err.response = { status: 404, data: { detail: "Model 'bad_model' is not available." } };
    throw err;
  };
  res = await fetch(`${baseUrl}/api/models/bad_model/metrics`);
  assert.equal(res.status, 404);
  body = await res.json();
  assert.equal(body.message, "Model 'bad_model' is not available.");

  // 9. Misconfigured non-FastAPI HTML 404 on /models -> 502 surfacing actual upstream HTML error
  mlService.mlClient.get = async () => {
    const err = new Error('Not Found');
    err.response = {
      status: 404,
      data: '<!doctype html><html lang=en><title>404 Not Found</title><h1>Not Found</h1></html>'
    };
    throw err;
  };
  res = await fetch(`${baseUrl}/api/models`);
  assert.equal(res.status, 502);
  body = await res.json();
  assert.match(body.message, /HTTP 404/i);
  assert.match(body.message, /GET \/models/);
  assert.match(body.message, /404 Not Found/);
});
