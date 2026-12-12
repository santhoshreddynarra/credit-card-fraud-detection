const express = require('express');
const { listPredictions, createPrediction } = require('../controllers/predictionController');

const router = express.Router();

router.get('/', listPredictions);
router.post('/', createPrediction);

module.exports = router;
