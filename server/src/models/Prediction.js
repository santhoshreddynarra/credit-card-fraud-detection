const mongoose = require('mongoose');
const { RISK_LEVELS } = require('../utils/constants');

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
    transactionMetadata: {
      Time: { type: Number, required: true },
      Amount: { type: Number, required: true }
    },
    sourceType: {
      type: String,
      enum: ['single', 'batch'],
      default: 'single'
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

predictionSchema.index({ createdAt: -1 });
predictionSchema.index({ modelName: 1, createdAt: -1 });

module.exports = mongoose.model('Prediction', predictionSchema);
