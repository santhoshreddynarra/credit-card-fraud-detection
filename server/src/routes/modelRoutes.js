const express = require('express');
const { getAvailableModels, getModelMetrics } = require('../controllers/modelController');

const router = express.Router();

router.get('/', getAvailableModels);
router.get('/:modelName/metrics', getModelMetrics);

module.exports = router;
