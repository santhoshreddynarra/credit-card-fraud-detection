const express = require('express');
const healthRoutes = require('./healthRoutes');
const modelRoutes = require('./modelRoutes');
const predictionRoutes = require('./predictionRoutes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/models', modelRoutes);
router.use('/predictions', predictionRoutes);

module.exports = router;
