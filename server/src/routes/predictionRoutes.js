const express = require('express');
const env = require('../config/env');
const { createRateLimiter } = require('../middleware/rateLimiter');
const {
  getSampleTransaction,
  listBatchUploads,
  listPredictions,
  predictBatchTransactions,
  predictSingleTransaction
} = require('../controllers/predictionController');

const router = express.Router();

const singlePredictionLimiter = createRateLimiter({
  windowMs: env.predictRateLimitWindowMs,
  maxRequests: env.predictRateLimitMax,
  keyPrefix: 'predict-single',
  message: 'Single prediction rate limit exceeded. Please wait before submitting more requests.'
});

const batchPredictionLimiter = createRateLimiter({
  windowMs: env.predictRateLimitWindowMs,
  maxRequests: env.batchRateLimitMax,
  keyPrefix: 'predict-batch',
  message: 'Batch prediction rate limit exceeded. Please wait before uploading another batch.'
});

router.get('/', listPredictions);
router.get('/batches', listBatchUploads);
router.get('/samples/:sampleType', getSampleTransaction);
router.post('/single', singlePredictionLimiter, predictSingleTransaction);
router.post('/batch', batchPredictionLimiter, predictBatchTransactions);

module.exports = router;
