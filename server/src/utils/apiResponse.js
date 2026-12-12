const sendSuccess = (res, statusCode, payload) => {
  return res.status(statusCode).json({
    success: true,
    ...payload
  });
};

const sendError = (res, statusCode, message, details = null) => {
  const body = {
    success: false,
    message
  };

  if (details !== null) {
    body.details = details;
  }

  return res.status(statusCode).json(body);
};

module.exports = {
  sendSuccess,
  sendError
};
