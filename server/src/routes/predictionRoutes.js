const express = require('express');
const {
  listPredictions,
  predictSingleTransaction,
  predictBatchTransactions
} = require('../controllers/predictionController');

const router = express.Router();

router.get('/', listPredictions);
router.post('/single', predictSingleTransaction);
router.post('/batch', predictBatchTransactions);

module.exports = router;
