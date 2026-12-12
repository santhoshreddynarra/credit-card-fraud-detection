const mlService = require('../services/mlService');
const { MODEL_NAME_REGEX } = require('../utils/constants');
const { sendError, sendSuccess } = require('../utils/apiResponse');

const validateModelNameParam = (raw) => {
  const modelName = (raw || '').trim();
  if (!MODEL_NAME_REGEX.test(modelName)) {
    const err = new Error(
      'Invalid modelName format. Allowed characters: lowercase letters, digits, underscores.'
    );
    err.statusCode = 400;
    throw err;
  }
  return modelName;
};

const getDatasetAnalytics = async (req, res, next) => {
  try {
    const feature = typeof req.query.feature === 'string' && req.query.feature.trim()
      ? req.query.feature.trim()
      : 'V14';
    const data = await mlService.getDatasetAnalytics(feature);
    return sendSuccess(res, 200, { analytics: data });
  } catch (error) {
    return next(error);
  }
};

const getModelsAnalytics = async (req, res, next) => {
  try {
    const data = await mlService.getModelsAnalytics();
    return sendSuccess(res, 200, { analytics: data });
  } catch (error) {
    return next(error);
  }
};

const getModelAnalytics = async (req, res, next) => {
  try {
    const modelName = validateModelNameParam(req.params.modelName);
    const data = await mlService.getModelAnalytics(modelName);
    return sendSuccess(res, 200, { model: data });
  } catch (error) {
    return next(error);
  }
};

const getModelConfusionMatrix = async (req, res, next) => {
  try {
    const modelName = validateModelNameParam(req.params.modelName);
    const data = await mlService.getModelConfusionMatrix(modelName);
    return sendSuccess(res, 200, { confusionMatrix: data });
  } catch (error) {
    return next(error);
  }
};

const getModelFeatureImportance = async (req, res, next) => {
  try {
    const modelName = validateModelNameParam(req.params.modelName);
    const topN = req.query.top_n !== undefined ? Number(req.query.top_n) : 15;
    if (!Number.isInteger(topN) || topN < 1 || topN > 30) {
      return sendError(res, 400, 'top_n must be an integer between 1 and 30.');
    }
    const data = await mlService.getModelFeatureImportance(modelName, topN);
    return sendSuccess(res, 200, { featureImportance: data });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getDatasetAnalytics,
  getModelsAnalytics,
  getModelAnalytics,
  getModelConfusionMatrix,
  getModelFeatureImportance
};
