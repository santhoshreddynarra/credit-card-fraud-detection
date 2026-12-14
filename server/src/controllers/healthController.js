const env = require('../config/env');
const { verifyDatabaseHealth } = require('../config/db');
const { checkMlHealth } = require('../services/mlService');
const { sendSuccess } = require('../utils/apiResponse');

const getHealth = async (req, res, next) => {
  try {
    const [database, mlService] = await Promise.all([
      verifyDatabaseHealth(),
      checkMlHealth()
    ]);

    const availableModelsCount = Array.isArray(mlService?.details?.available_models)
      ? mlService.details.available_models.length
      : 0;
    const mlReachable = ['connected', 'degraded', 'incompatible'].includes(mlService?.status);
    const modelsLoaded = Boolean(
      mlService?.status === 'connected' && mlService?.details?.models_loaded && availableModelsCount > 0
    );

    return sendSuccess(res, 200, {
      status: 'ok',
      service: 'fraudshield-backend',
      environment: env.nodeEnv,
      version: '0.1.0',
      phase: 'phase-1-foundation',
      timestamp: new Date().toISOString(),
      readiness: {
        expressReachable: true,
        mlReachable,
        mlServiceCompatible: mlService?.status === 'connected' || mlService?.status === 'degraded',
        modelsLoaded,
        availableModelsCount,
        databaseConnected: database?.status === 'connected'
      },
      database,
      mlService
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getHealth
};
