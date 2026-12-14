const path = require('path');
const BatchUpload = require('../models/BatchUpload');
const Prediction = require('../models/Prediction');
const { getDatabaseStatus, sanitizeMongoError } = require('../config/db');
const mlService = require('./mlService');
const { MAX_CSV_BYTES, parseAndValidateCsvText } = require('../utils/csvParser');
const {
  extractModelName,
  extractOptionalThreshold,
  validateBatchTransactionsPayload,
  validateSingleTransactionPayload
} = require('../utils/transactionValidator');

const SUBMISSION_TTL_MS = 15000;
const recentSubmissions = new Map();

const pruneExpiredSubmissions = (now) => {
  for (const [key, expiresAt] of recentSubmissions.entries()) {
    if (expiresAt <= now) {
      recentSubmissions.delete(key);
    }
  }
};

const claimSubmissionKey = (submissionKey) => {
  if (!submissionKey || typeof submissionKey !== 'string') {
    return;
  }
  const trimmed = submissionKey.trim();
  if (!trimmed) return;

  const now = Date.now();
  pruneExpiredSubmissions(now);

  if (recentSubmissions.has(trimmed)) {
    const err = new Error('Duplicate submission detected. Please wait for the current request to complete.');
    err.statusCode = 409;
    throw err;
  }

  recentSubmissions.set(trimmed, now + SUBMISSION_TTL_MS);
};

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
    console.warn(`[Prediction] Could not persist record to MongoDB: ${sanitizeMongoError(error.message)}`);
    return { persisted: false, predictionId: null };
  }
};

const fetchSampleTransaction = async (sampleType, index = null) => {
  const normalized = typeof sampleType === 'string' ? sampleType.trim().toLowerCase() : '';
  if (!['legitimate', 'fraudulent'].includes(normalized)) {
    const err = new Error("Sample type must be 'legitimate' or 'fraudulent'.");
    err.statusCode = 400;
    throw err;
  }

  return mlService.getSampleTransaction(normalized, index);
};

const runSinglePrediction = async (body, submissionKey = null) => {
  claimSubmissionKey(submissionKey);

  const payload = validateSingleTransactionPayload(body);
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

  return {
    ...mlResult,
    sourceType: 'single',
    persisted,
    predictionId
  };
};

const runBatchPrediction = async (body, submissionKey = null) => {
  claimSubmissionKey(submissionKey);

  const modelName = extractModelName(body);
  const threshold = extractOptionalThreshold(body);
  let transactions = [];
  let hadTargetColumn = false;
  let inferredBytes = 0;

  if (typeof body.csvText === 'string') {
    const parsed = parseAndValidateCsvText(body.csvText);
    transactions = parsed.transactions;
    hadTargetColumn = parsed.hadTargetColumn;
    inferredBytes = parsed.byteSize;
  } else {
    const validated = validateBatchTransactionsPayload(body);
    transactions = validated.transactions;
    inferredBytes = Buffer.byteLength(JSON.stringify(transactions), 'utf8');
  }

  const rawFileName =
    typeof body.fileName === 'string' && body.fileName.trim()
      ? path.basename(body.fileName.trim()).replace(/[^a-zA-Z0-9._-]/g, '_')
      : 'batch_upload.csv';
  const fileName = (rawFileName || 'batch_upload.csv').slice(0, 200);

  const fileSizeBytes =
    typeof body.fileSizeBytes === 'number' && body.fileSizeBytes >= 0
      ? body.fileSizeBytes
      : inferredBytes;

  if (fileSizeBytes > MAX_CSV_BYTES) {
    const err = new Error('Uploaded file exceeds maximum allowed size of 5 MB.');
    err.statusCode = 413;
    throw err;
  }

  const dbConnected = getDatabaseStatus().status === 'connected';
  let batchDoc = null;

  if (dbConnected) {
    try {
      batchDoc = await BatchUpload.create({
        fileName,
        fileSizeBytes,
        rowCount: transactions.length,
        modelName,
        status: 'pending'
      });
    } catch (error) {
      console.warn(`[BatchUpload] Could not create batch record: ${sanitizeMongoError(error.message)}`);
    }
  }

  let mlResult;
  try {
    mlResult = await mlService.predictBatch({
      model_name: modelName,
      ...(threshold !== null ? { threshold } : {}),
      transactions
    });
  } catch (error) {
    if (batchDoc) {
      await BatchUpload.findByIdAndUpdate(batchDoc._id, {
        status: 'failed',
        errorMessage: error.message
      }).catch(() => {});
    }
    throw error;
  }

  if (batchDoc) {
    await BatchUpload.findByIdAndUpdate(batchDoc._id, {
      status: 'completed',
      fraudCount: mlResult.fraud_count,
      legitimateCount: mlResult.legitimate_count
    }).catch(() => {});
  }

  const hasFraud = mlResult.fraud_count > 0;
  const { persisted, predictionId } = await persistPredictionRecord({
    modelName: mlResult.model_name,
    prediction: hasFraud ? 1 : 0,
    isFraud: hasFraud,
    fraudProbability: mlResult.fraud_rate,
    riskLevel: deriveBatchRiskLevel(mlResult.fraud_rate),
    sourceType: 'batch',
    predictedAt: new Date(),
    batchId: batchDoc ? batchDoc._id : null,
    batchSummary: {
      totalProcessed: mlResult.total_processed,
      fraudCount: mlResult.fraud_count,
      legitimateCount: mlResult.legitimate_count,
      fraudRate: mlResult.fraud_rate,
      riskLevelCounts: mlResult.risk_level_counts
    }
  });

  return {
    ...mlResult,
    fileName,
    fileSizeBytes,
    hadTargetColumn,
    sourceType: 'batch',
    batchId: batchDoc ? batchDoc._id : null,
    persisted,
    predictionId
  };
};

const listPredictionHistory = async ({ limit = 25, sourceType = null } = {}) => {
  const dbStatus = getDatabaseStatus();
  if (dbStatus.status !== 'connected') {
    return {
      data: [],
      total: 0,
      databaseStatus: dbStatus.status,
      message: 'Database is not connected; no stored prediction records available.'
    };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
  const filter = {};
  if (sourceType === 'single' || sourceType === 'batch') {
    filter.sourceType = sourceType;
  }

  try {
    const [records, total] = await Promise.all([
      Prediction.find(filter)
        .select('-__v')
        .sort({ predictedAt: -1, createdAt: -1 })
        .limit(safeLimit)
        .populate('batchId', 'fileName fileSizeBytes rowCount status')
        .lean(),
      Prediction.countDocuments(filter)
    ]);

    return {
      data: records,
      total,
      databaseStatus: 'connected'
    };
  } catch (error) {
    console.warn(`[Prediction] History query failed: ${sanitizeMongoError(error.message)}`);
    return {
      data: [],
      total: 0,
      databaseStatus: 'disconnected',
      message: 'Database temporarily unavailable; prediction history could not be loaded.'
    };
  }
};

const listBatchUploads = async ({ limit = 20 } = {}) => {
  const dbStatus = getDatabaseStatus();
  if (dbStatus.status !== 'connected') {
    return {
      data: [],
      total: 0,
      databaseStatus: dbStatus.status,
      message: 'Database is not connected; no batch upload metadata available.'
    };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  try {
    const [batches, total] = await Promise.all([
      BatchUpload.find().sort({ createdAt: -1 }).limit(safeLimit).lean(),
      BatchUpload.countDocuments()
    ]);

    return {
      data: batches,
      total,
      databaseStatus: 'connected'
    };
  } catch (error) {
    console.warn(`[BatchUpload] Query failed: ${sanitizeMongoError(error.message)}`);
    return {
      data: [],
      total: 0,
      databaseStatus: 'disconnected',
      message: 'Database temporarily unavailable; batch upload metadata could not be loaded.'
    };
  }
};

module.exports = {
  fetchSampleTransaction,
  runSinglePrediction,
  runBatchPrediction,
  listPredictionHistory,
  listBatchUploads
};
