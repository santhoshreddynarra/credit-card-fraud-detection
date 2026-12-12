const Prediction = require('../models/Prediction');
const { getDatabaseStatus } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/apiResponse');

const listPredictions = async (req, res, next) => {
  try {
    const dbStatus = getDatabaseStatus();
    if (dbStatus.status !== 'connected') {
      return sendSuccess(res, 200, {
        data: [],
        total: 0,
        databaseStatus: dbStatus.status,
        message: 'Database is not connected; no stored prediction records available.'
      });
    }

    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const [records, total] = await Promise.all([
      Prediction.find().sort({ createdAt: -1 }).limit(limit).lean(),
      Prediction.countDocuments()
    ]);

    return sendSuccess(res, 200, {
      data: records,
      total
    });
  } catch (error) {
    return next(error);
  }
};

const createPrediction = async (req, res) => {
  return sendError(
    res,
    501,
    'ML inference is not implemented in Phase 1. Models will be integrated in Phase 2.'
  );
};

module.exports = {
  listPredictions,
  createPrediction
};
