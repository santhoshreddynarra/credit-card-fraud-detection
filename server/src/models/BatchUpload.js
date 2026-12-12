const mongoose = require('mongoose');

const batchUploadSchema = new mongoose.Schema(
  {
    fileName: {
      type: String,
      required: true,
      trim: true
    },
    fileSizeBytes: {
      type: Number,
      required: true,
      min: 0
    },
    rowCount: {
      type: Number,
      required: true,
      min: 0
    },
    modelName: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed'],
      default: 'pending'
    },
    fraudCount: {
      type: Number,
      default: 0,
      min: 0
    },
    legitimateCount: {
      type: Number,
      default: 0,
      min: 0
    },
    errorMessage: {
      type: String,
      default: null
    }
  },
  {
    timestamps: true
  }
);

batchUploadSchema.index({ createdAt: -1 });

module.exports = mongoose.model('BatchUpload', batchUploadSchema);
