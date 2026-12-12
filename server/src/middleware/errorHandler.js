const env = require('../config/env');
const { sendError } = require('../utils/apiResponse');

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return sendError(res, 413, 'Request payload exceeds maximum allowed size.');
  }

  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return sendError(res, 400, 'Malformed JSON request body.');
  }

  if (err.name === 'ValidationError') {
    return sendError(res, 400, err.message);
  }

  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal server error';
  const details = err.validationErrors
    ? { validationErrors: err.validationErrors }
    : env.nodeEnv === 'development' && statusCode >= 500
      ? err.stack
      : null;

  return sendError(res, statusCode, message, details);
};

module.exports = errorHandler;
