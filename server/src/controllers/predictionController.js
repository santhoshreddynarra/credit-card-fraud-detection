const predictionService = require('../services/predictionService');
const { sendSuccess } = require('../utils/apiResponse');

const listPredictions = async (req, res, next) => {
  try {
    const result = await predictionService.listPredictionHistory({
      limit: req.query.limit,
      sourceType: req.query.sourceType
    });
    return sendSuccess(res, 200, result);
  } catch (error) {
    return next(error);
  }
};

const listBatchUploads = async (req, res, next) => {
  try {
    const result = await predictionService.listBatchUploads({
      limit: req.query.limit
    });
    return sendSuccess(res, 200, result);
  } catch (error) {
    return next(error);
  }
};

const getSampleTransaction = async (req, res, next) => {
  try {
    const rawIndex = req.query.index;
    const index = rawIndex !== undefined && rawIndex !== '' ? Number(rawIndex) : null;
    if (index !== null && (!Number.isInteger(index) || index < 0)) {
      const err = new Error('index query parameter must be a non-negative integer.');
      err.statusCode = 400;
      throw err;
    }

    const result = await predictionService.fetchSampleTransaction(req.params.sampleType, index);
    return sendSuccess(res, 200, { sample: result });
  } catch (error) {
    return next(error);
  }
};

const predictSingleTransaction = async (req, res, next) => {
  try {
    const submissionKey = req.get('X-Submission-Id') || req.body?.submissionId || null;
    const data = await predictionService.runSinglePrediction(req.body, submissionKey);
    return sendSuccess(res, 200, { data });
  } catch (error) {
    return next(error);
  }
};

const predictBatchTransactions = async (req, res, next) => {
  try {
    const submissionKey = req.get('X-Submission-Id') || req.body?.submissionId || null;
    const data = await predictionService.runBatchPrediction(req.body, submissionKey);
    return sendSuccess(res, 200, { data });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  listPredictions,
  listBatchUploads,
  getSampleTransaction,
  predictSingleTransaction,
  predictBatchTransactions
};
