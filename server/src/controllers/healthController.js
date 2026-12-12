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

    return sendSuccess(res, 200, {
      status: 'ok',
      service: 'fraudshield-backend',
      environment: env.nodeEnv,
      version: '0.1.0',
      phase: 'phase-1-foundation',
      timestamp: new Date().toISOString(),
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
