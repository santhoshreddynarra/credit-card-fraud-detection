const mlService = require('../services/mlService');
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
    const { modelName } = req.params;
    if (!modelName || !modelName.trim()) {
      return sendError(res, 400, 'modelName route parameter is required.');
    }

    const result = await mlService.getModelMetrics(modelName.trim());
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
