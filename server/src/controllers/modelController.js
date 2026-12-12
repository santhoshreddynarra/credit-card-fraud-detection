const mlService = require('../services/mlService');
const { MODEL_NAME_REGEX } = require('../utils/constants');
const { sendSuccess, sendError } = require('../utils/apiResponse');

const getAvailableModels = async (req, res, next) => {
  try {
    const result = await mlService.listModels();
    return sendSuccess(res, 200, {
      totalModels: result.total_models,
      models: result.models,
      loadErrors: result.load_errors || {}
    });
  } catch (error) {
    return next(error);
  }
};

const getModelMetrics = async (req, res, next) => {
  try {
    const modelName = (req.params.modelName || '').trim();
    if (!MODEL_NAME_REGEX.test(modelName)) {
      return sendError(
        res,
        400,
        'Invalid modelName format. Allowed characters: lowercase letters, digits, underscores.'
      );
    }

    const result = await mlService.getModelMetrics(modelName);
    return sendSuccess(res, 200, {
      model: result
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getAvailableModels,
  getModelMetrics
};
