const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');

const app = require('../src/app');
const env = require('../src/config/env');
const db = require('../src/config/db');
const Prediction = require('../src/models/Prediction');
const BatchUpload = require('../src/models/BatchUpload');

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

test('sanitizeMongoError redacts URI credentials and connection strings safely', () => {
  const rawSrv = 'Authentication failed for mongodb+srv://alice:SuperSecret123@cluster0.xyz.mongodb.net/fraudshield';
  const safeSrv = db.sanitizeMongoError(rawSrv);
  assert.equal(safeSrv.includes('SuperSecret123'), false);
  assert.equal(safeSrv.includes('alice'), false);
  assert.match(safeSrv, /mongodb\+srv:\/\/<redacted>@cluster0\.xyz\.mongodb\.net\/fraudshield/);

  const rawStd = 'connect ECONNREFUSED mongodb://admin:Pass456@127.0.0.1:27017/fraudshield?password=abc';
  const safeStd = db.sanitizeMongoError(rawStd);
  assert.equal(safeStd.includes('Pass456'), false);
  assert.equal(safeStd.includes('admin'), false);
  assert.equal(safeStd.includes('password=abc'), false);
  assert.match(safeStd, /mongodb:\/\/<redacted>@127\.0\.0\.1:27017/);
});

test('getConnectionMode and isUriConfigured distinguish local, Atlas, and placeholder URIs', () => {
  assert.equal(db.isUriConfigured(''), false);
  assert.equal(db.isUriConfigured('mongodb+srv://<username>:<password>@<cluster>.mongodb.net/fraudshield'), false);
  assert.equal(db.isUriConfigured('http://127.0.0.1:27017/fraudshield'), false);

  assert.equal(db.isUriConfigured('mongodb://127.0.0.1:27017/fraudshield'), true);
  assert.equal(db.getConnectionMode('mongodb://127.0.0.1:27017/fraudshield'), 'local');
  assert.equal(db.getConnectionMode('mongodb://localhost:27017/fraudshield'), 'local');

  assert.equal(db.isUriConfigured('mongodb+srv://user:pass@cluster0.abcde.mongodb.net/fraudshield'), true);
  assert.equal(db.getConnectionMode('mongodb+srv://user:pass@cluster0.abcde.mongodb.net/fraudshield'), 'atlas');
});

test('connectDB sanitizes failure errors, never lies about readyState, and routes handle disconnected DB gracefully', async (t) => {
  const originalUri = env.mongodbUri;
  const originalConnect = mongoose.connect;

  t.after(async () => {
    env.mongodbUri = originalUri;
    mongoose.connect = originalConnect;
    delete mongoose.connection.readyState;
    delete mongoose.connection.db;
    await db.disconnectDB();
  });

  env.mongodbUri = 'mongodb+srv://secretuser:TopSecretPass@cluster0.invalid.mongodb.net/fraudshield';
  mongoose.connect = async () => {
    throw new Error('Failed connecting to mongodb+srv://secretuser:TopSecretPass@cluster0.invalid.mongodb.net/fraudshield');
  };

  const connected = await db.connectDB({ retryOnFailure: false });
  assert.equal(connected, false);

  const status = db.getDatabaseStatus();
  assert.equal(status.configured, true);
  assert.equal(status.mode, 'atlas');
  assert.equal(status.status, 'disconnected');
  assert.equal(status.databaseName, null);
  assert.equal(status.error.includes('TopSecretPass'), false);
  assert.equal(status.error.includes('secretuser'), false);
  assert.match(status.error, /<redacted>@/);

  const { server, baseUrl } = await startExpressOnRandomPort();
  t.after(() => closeServer(server));

  // /api/health returns truthful disconnected DB status without exposing credentials
  let res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.database.status, 'disconnected');
  assert.equal(body.database.mode, 'atlas');
  assert.equal(JSON.stringify(body.database).includes('TopSecretPass'), false);

  // History & batch endpoints degrade cleanly instead of crashing when DB is down
  res = await fetch(`${baseUrl}/api/predictions`);
  assert.equal(res.status, 200);
  body = await res.json();
  assert.deepEqual(body.data, []);
  assert.equal(body.databaseStatus, 'disconnected');

  res = await fetch(`${baseUrl}/api/predictions/batches`);
  assert.equal(res.status, 200);
  body = await res.json();
  assert.deepEqual(body.data, []);
  assert.equal(body.databaseStatus, 'disconnected');
});

test('verifyDatabaseHealth and prediction history retrieval validate live ping & mid-query errors', async (t) => {
  const originalUri = env.mongodbUri;
  const originalFind = Prediction.find;
  const originalCount = Prediction.countDocuments;
  const originalBatchFind = BatchUpload.find;

  t.after(() => {
    env.mongodbUri = originalUri;
    Prediction.find = originalFind;
    Prediction.countDocuments = originalCount;
    BatchUpload.find = originalBatchFind;
    delete mongoose.connection.readyState;
    delete mongoose.connection.name;
    delete mongoose.connection.db;
  });

  env.mongodbUri = 'mongodb://127.0.0.1:27017/fraudshield';
  Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, get: () => 1 });
  Object.defineProperty(mongoose.connection, 'name', { configurable: true, get: () => 'fraudshield' });

  // Healthy ping -> connected
  let pingCalls = 0;
  Object.defineProperty(mongoose.connection, 'db', {
    configurable: true,
    get: () => ({
      admin: () => ({
        ping: async () => {
          pingCalls += 1;
          return { ok: 1 };
        }
      })
    })
  });

  const healthy = await db.verifyDatabaseHealth();
  assert.equal(pingCalls, 1);
  assert.equal(healthy.status, 'connected');
  assert.equal(healthy.databaseName, 'fraudshield');

  // Connected history retrieval works cleanly
  const sampleHistory = [
    { _id: 'p1', modelName: 'xgboost', prediction: 1, isFraud: true, fraudProbability: 0.99, riskLevel: 'HIGH', sourceType: 'single' }
  ];
  Prediction.find = () => ({
    select: () => ({
      sort: () => ({
        limit: () => ({
          populate: () => ({
            lean: async () => sampleHistory
          })
        })
      })
    })
  });
  Prediction.countDocuments = async () => 1;

  const { server, baseUrl } = await startExpressOnRandomPort();
  t.after(() => closeServer(server));

  let res = await fetch(`${baseUrl}/api/predictions?limit=10`);
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.databaseStatus, 'connected');
  assert.equal(body.total, 1);
  assert.equal(body.data[0].modelName, 'xgboost');

  // Failing query mid-request degrades safely instead of 500
  Prediction.find = () => {
    throw new Error('Topology destroyed for mongodb://u:p@localhost:27017');
  };
  res = await fetch(`${baseUrl}/api/predictions`);
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.databaseStatus, 'disconnected');
  assert.deepEqual(body.data, []);

  // Failing ping flips health to disconnected with sanitized message
  Object.defineProperty(mongoose.connection, 'db', {
    configurable: true,
    get: () => ({
      admin: () => ({
        ping: async () => {
          throw new Error('Ping timeout for mongodb://u:secretpw@127.0.0.1:27017');
        }
      })
    })
  });
  const unhealthy = await db.verifyDatabaseHealth();
  assert.equal(unhealthy.status, 'disconnected');
  assert.equal(unhealthy.error.includes('secretpw'), false);
});
