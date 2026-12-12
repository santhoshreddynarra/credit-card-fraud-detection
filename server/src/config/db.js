const mongoose = require('mongoose');
const env = require('./env');

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting'
};

const PLACEHOLDER_PATTERNS = [
  'your_mongodb_connection_string',
  '<username>',
  '<password>',
  '<cluster>'
];

let lastConnectionError = null;
let lastAttemptAt = null;
let lastConnectedAt = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
let listenersRegistered = false;
let isShuttingDown = false;
let hasBeenConnected = false;
let autoReconnectEnabled = true;
let activeConnectPromise = null;

/**
 * Strip embedded credentials or URI secrets before logging or surfacing errors.
 */
const sanitizeMongoError = (message) => {
  if (!message || typeof message !== 'string') {
    return 'Unknown MongoDB connection error.';
  }

  return message
    .replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://<redacted>@')
    .replace(/:\/\/[^:/\s]+:[^@\s]+@/g, '://<redacted>@')
    .replace(/(password|pwd|secret|token)=([^&\s]+)/gi, '$1=<redacted>');
};

/**
 * Classify target connection topology without exposing hostnames or credentials.
 */
const getConnectionMode = (uri = env.mongodbUri) => {
  const trimmed = (uri || '').trim();
  if (!isUriConfigured(trimmed)) {
    return 'not_configured';
  }
  if (/^mongodb\+srv:\/\//i.test(trimmed) || /\.mongodb\.net/i.test(trimmed)) {
    return 'atlas';
  }
  if (/^mongodb:\/\/([^/@]+@)?(localhost|127\.0\.0\.1|\[::1\])([:/?]|$)/i.test(trimmed)) {
    return 'local';
  }
  return 'custom';
};

const isUriConfigured = (uri = env.mongodbUri) => {
  const trimmed = (uri || '').trim();
  if (!trimmed) {
    return false;
  }
  if (!/^mongodb(\+srv)?:\/\//i.test(trimmed)) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_PATTERNS.some((pattern) => lower.includes(pattern));
};

const clearReconnectTimer = () => {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
};

const scheduleReconnect = () => {
  if (isShuttingDown || !isUriConfigured() || reconnectTimer) {
    return;
  }
  if (mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2) {
    return;
  }

  reconnectAttempts += 1;
  const baseDelay = Math.max(Number(env.mongoReconnectIntervalMs) || 15000, 1000);
  const delayMs = Math.min(baseDelay * Math.pow(2, Math.min(reconnectAttempts - 1, 2)), 60000);

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!isShuttingDown && mongoose.connection.readyState === 0) {
      connectDB({ retryOnFailure: true }).catch(() => {});
    }
  }, delayMs);

  // Do not block Node test runners or graceful exit solely for background retries.
  if (typeof reconnectTimer.unref === 'function') {
    reconnectTimer.unref();
  }
};

const ensureConnectionListeners = () => {
  if (listenersRegistered || typeof mongoose.connection?.on !== 'function') {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    hasBeenConnected = true;
    lastConnectionError = null;
    reconnectAttempts = 0;
    clearReconnectTimer();
    lastConnectedAt = new Date().toISOString();
    console.log(
      `[MongoDB] Connected to database: ${mongoose.connection.name || 'default'} (${getConnectionMode()})`
    );
  });

  mongoose.connection.on('reconnected', () => {
    hasBeenConnected = true;
    lastConnectionError = null;
    reconnectAttempts = 0;
    clearReconnectTimer();
    lastConnectedAt = new Date().toISOString();
    console.log(
      `[MongoDB] Reconnected to database: ${mongoose.connection.name || 'default'}`
    );
  });

  mongoose.connection.on('disconnected', () => {
    const previouslyConnected = hasBeenConnected;
    hasBeenConnected = false;
    if (!isShuttingDown && previouslyConnected && autoReconnectEnabled) {
      console.warn('[MongoDB] Connection lost. Will attempt automatic background reconnection.');
      scheduleReconnect();
    }
  });

  mongoose.connection.on('error', (error) => {
    const safeMessage = sanitizeMongoError(error?.message);
    lastConnectionError = safeMessage;
    console.error(`[MongoDB] Connection error: ${safeMessage}`);
  });
};

const connectDB = async ({ retryOnFailure = true } = {}) => {
  isShuttingDown = false;
  autoReconnectEnabled = retryOnFailure;
  ensureConnectionListeners();

  if (!isUriConfigured()) {
    lastConnectionError = 'MONGODB_URI is missing or uses an unconfigured placeholder.';
    console.warn('[MongoDB] MONGODB_URI is not configured. Running without database persistence.');
    return false;
  }

  if (mongoose.connection.readyState === 1) {
    lastConnectionError = null;
    return true;
  }

  if (activeConnectPromise) {
    return activeConnectPromise;
  }

  lastAttemptAt = new Date().toISOString();
  const mode = getConnectionMode();

  activeConnectPromise = (async () => {
    try {
      await mongoose.connect(env.mongodbUri, {
        serverSelectionTimeoutMS: env.mongoServerSelectionTimeoutMs,
        connectTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        maxPoolSize: 10
      });

      if (mongoose.connection.readyState !== 1) {
        lastConnectionError = 'Mongoose did not reach connected readyState.';
        if (retryOnFailure) scheduleReconnect();
        return false;
      }

      lastConnectionError = null;
      reconnectAttempts = 0;
      clearReconnectTimer();
      lastConnectedAt = new Date().toISOString();
      return true;
    } catch (error) {
      const safeMessage = sanitizeMongoError(error?.message);
      lastConnectionError = safeMessage;
      console.error(`[MongoDB] Connection failed (${mode}): ${safeMessage}`);
      if (retryOnFailure) {
        scheduleReconnect();
      }
      return false;
    } finally {
      activeConnectPromise = null;
    }
  })();

  return activeConnectPromise;
};

const disconnectDB = async () => {
  isShuttingDown = true;
  autoReconnectEnabled = false;
  hasBeenConnected = false;
  clearReconnectTimer();

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

const getDatabaseStatus = () => {
  const configured = isUriConfigured();
  const readyState = mongoose.connection.readyState;
  const mode = getConnectionMode();

  if (!configured) {
    return {
      configured: false,
      status: 'not_configured',
      mode: 'not_configured',
      databaseName: null,
      lastAttemptAt,
      lastConnectedAt: null,
      error: lastConnectionError
    };
  }

  const isConnected = readyState === 1;
  return {
    configured: true,
    status: READY_STATE_LABELS[readyState] || 'unknown',
    mode,
    databaseName: isConnected ? mongoose.connection.name || null : null,
    lastAttemptAt,
    lastConnectedAt: isConnected ? lastConnectedAt : null,
    error: isConnected ? null : lastConnectionError
  };
};

/**
 * Verify live database responsiveness when connected; falls back gracefully for tests or disconnected state.
 */
const verifyDatabaseHealth = async () => {
  const baseStatus = getDatabaseStatus();
  if (baseStatus.status !== 'connected') {
    return baseStatus;
  }

  const adminFn = mongoose.connection?.db?.admin;
  if (typeof adminFn !== 'function') {
    return baseStatus;
  }

  let timeoutId = null;
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Database ping timed out.')), 2000);
        if (typeof timeoutId.unref === 'function') {
          timeoutId.unref();
        }
      })
    ]);
    return baseStatus;
  } catch (error) {
    const safeMessage = sanitizeMongoError(error?.message);
    lastConnectionError = safeMessage;
    return {
      ...baseStatus,
      status: 'disconnected',
      databaseName: null,
      error: safeMessage
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

module.exports = {
  connectDB,
  disconnectDB,
  getDatabaseStatus,
  verifyDatabaseHealth,
  sanitizeMongoError,
  getConnectionMode,
  isUriConfigured
};
