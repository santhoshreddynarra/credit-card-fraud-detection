const app = require('./app');
const env = require('./config/env');
const { connectDB, disconnectDB, getDatabaseStatus } = require('./config/db');

const startServer = async () => {
  // Attempt initial DB connection before binding HTTP so ready deployments start with DB active,
  // while gracefully continuing with background retries if the database is temporarily unreachable.
  const connected = await connectDB({ retryOnFailure: true });
  const dbStatus = getDatabaseStatus();

  if (connected) {
    console.log(`[Express] Database ready (${dbStatus.mode}:${dbStatus.databaseName || 'default'}).`);
  } else {
    console.warn(
      `[Express] Starting HTTP server in degraded DB mode (status=${dbStatus.status}, mode=${dbStatus.mode}).`
    );
  }

  const server = app.listen(env.port, env.host, () => {
    console.log(`[Express] FraudShield backend listening on ${env.host}:${env.port} (${env.nodeEnv})`);
    console.log(
      `[Express] Configured ML service URL: ${env.mlServiceUrl || '<not configured>'}`
    );
    if (env.nodeEnv === 'production') {
      if (env.allowedOrigins.length === 0) {
        console.warn(
          '[Express] Warning: CLIENT_URL is not configured in production; browser origins will be rejected by CORS (403).'
        );
      }
      if (!env.mlServiceConfigured) {
        console.warn(`[Express] Warning: ${env.mlServiceConfigError}`);
      }
    }
  });

  const shutdown = async (signal) => {
    console.log(`[Express] ${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      try {
        await disconnectDB();
      } finally {
        process.exit(0);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer();
