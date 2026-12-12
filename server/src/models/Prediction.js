const mongoose = require('mongoose');
const { RISK_LEVELS } = require('../utils/constants');

const batchSummarySchema = new mongoose.Schema(
  {
    totalProcessed: { type: Number, required: true, min: 1 },
    fraudCount: { type: Number, required: true, min: 0 },
    legitimateCount: { type: Number, required: true, min: 0 },
    fraudRate: { type: Number, required: true, min: 0, max: 1 },
    riskLevelCounts: {
      LOW: { type: Number, default: 0, min: 0 },
      MEDIUM: { type: Number, default: 0, min: 0 },
      HIGH: { type: Number, default: 0, min: 0 }
    }
  },
  { _id: false }
);

const predictionSchema = new mongoose.Schema(
  {
    modelName: {
      type: String,
      required: true,
      trim: true
    },
    prediction: {
      type: Number,
      required: true,
      enum: [0, 1]
    },
    isFraud: {
      type: Boolean,
      required: true
    },
    fraudProbability: {
      type: Number,
      required: true,
      min: 0,
      max: 1
    },
    riskLevel: {
      type: String,
      required: true,
      enum: Object.values(RISK_LEVELS)
    },
    sourceType: {
      type: String,
      required: true,
      enum: ['single', 'batch'],
      default: 'single'
    },
    predictedAt: {
      type: Date,
      required: true,
      default: Date.now
    },
    // Non-PII summary attributes only; PCA vectors V1-V28 are not stored unnecessarily
    transactionSummary: {
      Time: { type: Number },
      Amount: { type: Number }
    },
    batchSummary: {
      type: batchSummarySchema,
      default: null
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BatchUpload',
      default: null
    }
  },
  {
    timestamps: true
  }
);

predictionSchema.index({ predictedAt: -1 });
predictionSchema.index({ modelName: 1, predictedAt: -1 });
predictionSchema.index({ sourceType: 1, predictedAt: -1 });

module.exports = mongoose.model('Prediction', predictionSchema);
