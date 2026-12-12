const express = require('express');
const {
  getDatasetAnalytics,
  getModelAnalytics,
  getModelConfusionMatrix,
  getModelFeatureImportance,
  getModelsAnalytics
} = require('../controllers/analyticsController');

const router = express.Router();

router.get('/dataset', getDatasetAnalytics);
router.get('/models', getModelsAnalytics);
router.get('/models/:modelName', getModelAnalytics);
router.get('/models/:modelName/confusion-matrix', getModelConfusionMatrix);
router.get('/models/:modelName/feature-importance', getModelFeatureImportance);

module.exports = router;
