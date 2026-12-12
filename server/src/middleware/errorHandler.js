const env = require('../config/env');
const { sendError } = require('../utils/apiResponse');

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal server error';
  const details = env.nodeEnv === 'development' ? err.stack : null;

  return sendError(res, statusCode, message, details);
};

module.exports = errorHandler;
