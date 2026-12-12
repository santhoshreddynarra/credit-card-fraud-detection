const Prediction = require('../models/Prediction');
const { getDatabaseStatus } = require('../config/db');
const mlService = require('../services/mlService');
const { sendSuccess } = require('../utils/apiResponse');
const {
  validateBatchTransactionsPayload,
  validateSingleTransactionPayload
} = require('../utils/transactionValidator');

const deriveBatchRiskLevel = (fraudRate) => {
  if (fraudRate >= 0.7) return 'HIGH';
  if (fraudRate >= 0.3) return 'MEDIUM';
  return 'LOW';
};

const persistPredictionRecord = async (record) => {
  const dbStatus = getDatabaseStatus();
  if (dbStatus.status !== 'connected') {
    return { persisted: false, predictionId: null };
  }

  try {
    const created = await Prediction.create(record);
    return { persisted: true, predictionId: created._id };
  } catch (error) {
    console.warn(`[Prediction] Could not persist record to MongoDB: ${error.message}`);
    return { persisted: false, predictionId: null };
  }
};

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
      Prediction.find().sort({ predictedAt: -1, createdAt: -1 }).limit(limit).lean(),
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

const predictSingleTransaction = async (req, res, next) => {
  try {
    const payload = validateSingleTransactionPayload(req.body);
    const mlResult = await mlService.predictSingle(payload);

    const { persisted, predictionId } = await persistPredictionRecord({
      modelName: mlResult.model_name,
      prediction: mlResult.prediction,
      isFraud: mlResult.is_fraud,
      fraudProbability: mlResult.fraud_probability,
      riskLevel: mlResult.risk_level,
      sourceType: 'single',
      predictedAt: new Date(),
      transactionSummary: {
        Time: payload.Time,
        Amount: payload.Amount
      }
    });

    return sendSuccess(res, 200, {
      data: {
        ...mlResult,
        sourceType: 'single',
        persisted,
        predictionId
      }
    });
  } catch (error) {
    return next(error);
  }
};

const predictBatchTransactions = async (req, res, next) => {
  try {
    const payload = validateBatchTransactionsPayload(req.body);
    const mlResult = await mlService.predictBatch(payload);

    const hasFraud = mlResult.fraud_count > 0;
    const { persisted, predictionId } = await persistPredictionRecord({
      modelName: mlResult.model_name,
      prediction: hasFraud ? 1 : 0,
      isFraud: hasFraud,
      fraudProbability: mlResult.fraud_rate,
      riskLevel: deriveBatchRiskLevel(mlResult.fraud_rate),
      sourceType: 'batch',
      predictedAt: new Date(),
      batchSummary: {
        totalProcessed: mlResult.total_processed,
        fraudCount: mlResult.fraud_count,
        legitimateCount: mlResult.legitimate_count,
        fraudRate: mlResult.fraud_rate,
        riskLevelCounts: mlResult.risk_level_counts
      }
    });

    return sendSuccess(res, 200, {
      data: {
        ...mlResult,
        sourceType: 'batch',
        persisted,
        predictionId
      }
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  listPredictions,
  predictSingleTransaction,
  predictBatchTransactions
};
