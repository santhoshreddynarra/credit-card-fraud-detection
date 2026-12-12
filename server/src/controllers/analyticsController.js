const mlService = require('../services/mlService');
const { sendError, sendSuccess } = require('../utils/apiResponse');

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
    const { modelName } = req.params;
    if (!modelName || !modelName.trim()) {
      return sendError(res, 400, 'modelName route parameter is required.');
    }
    const data = await mlService.getModelAnalytics(modelName.trim());
    return sendSuccess(res, 200, { model: data });
  } catch (error) {
    return next(error);
  }
};

const getModelConfusionMatrix = async (req, res, next) => {
  try {
    const { modelName } = req.params;
    if (!modelName || !modelName.trim()) {
      return sendError(res, 400, 'modelName route parameter is required.');
    }
    const data = await mlService.getModelConfusionMatrix(modelName.trim());
    return sendSuccess(res, 200, { confusionMatrix: data });
  } catch (error) {
    return next(error);
  }
};

const getModelFeatureImportance = async (req, res, next) => {
  try {
    const { modelName } = req.params;
    if (!modelName || !modelName.trim()) {
      return sendError(res, 400, 'modelName route parameter is required.');
    }
    const topN = req.query.top_n !== undefined ? Number(req.query.top_n) : 15;
    if (!Number.isInteger(topN) || topN < 1 || topN > 30) {
      return sendError(res, 400, 'top_n must be an integer between 1 and 30.');
    }
    const data = await mlService.getModelFeatureImportance(modelName.trim(), topN);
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
