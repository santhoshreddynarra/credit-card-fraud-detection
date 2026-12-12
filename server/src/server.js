const app = require('./app');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');

const startServer = async () => {
  await connectDB();

  const server = app.listen(env.port, () => {
    console.log(`[Express] FraudShield backend listening on port ${env.port} (${env.nodeEnv})`);
    console.log(`[Express] Configured ML service URL: ${env.mlServiceUrl}`);
  });

  const shutdown = async (signal) => {
    console.log(`[Express] ${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer();
