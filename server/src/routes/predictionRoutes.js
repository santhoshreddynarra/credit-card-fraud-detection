const express = require('express');
const {
  getSampleTransaction,
  listBatchUploads,
  listPredictions,
  predictBatchTransactions,
  predictSingleTransaction
} = require('../controllers/predictionController');

const router = express.Router();

router.get('/', listPredictions);
router.get('/batches', listBatchUploads);
router.get('/samples/:sampleType', getSampleTransaction);
router.post('/single', predictSingleTransaction);
router.post('/batch', predictBatchTransactions);

module.exports = router;
