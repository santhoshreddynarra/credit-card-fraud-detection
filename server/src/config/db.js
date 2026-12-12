const mongoose = require('mongoose');
const env = require('./env');

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting'
};

let lastConnectionError = null;

const isUriConfigured = () => {
  if (!env.mongodbUri) {
    return false;
  }
  return !env.mongodbUri.includes('your_mongodb_connection_string');
};

const connectDB = async () => {
  if (!isUriConfigured()) {
    lastConnectionError = 'MONGODB_URI is not configured.';
    console.warn('[MongoDB] MONGODB_URI is not configured. Running without active database connection.');
    return false;
  }

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5000
    });
    lastConnectionError = null;
    console.log(`[MongoDB] Connected to database: ${mongoose.connection.name}`);
    return true;
  } catch (error) {
    lastConnectionError = error.message;
    console.error(`[MongoDB] Connection failed: ${error.message}`);
    return false;
  }
};

const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

const getDatabaseStatus = () => {
  const configured = isUriConfigured();
  const readyState = mongoose.connection.readyState;

  if (!configured) {
    return {
      configured: false,
      status: 'not_configured',
      error: lastConnectionError
    };
  }

  return {
    configured: true,
    status: READY_STATE_LABELS[readyState] || 'unknown',
    databaseName: readyState === 1 ? mongoose.connection.name : null,
    error: readyState === 1 ? null : lastConnectionError
  };
};

module.exports = {
  connectDB,
  disconnectDB,
  getDatabaseStatus
};
