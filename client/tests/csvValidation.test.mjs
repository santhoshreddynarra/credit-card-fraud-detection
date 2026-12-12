import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildBatchExportCsv,
  generateCsvTemplateContent,
  parseCsvTextForBatch,
  sanitizeExportFileName
} from '../src/utils/csvHelper.js';
import {
  REQUIRED_TRANSACTION_FEATURES,
  validateTransactionFormValues
} from '../src/utils/transactionSchema.js';

const buildRowValues = (overrides = {}) => {
  const base = {};
  REQUIRED_TRANSACTION_FEATURES.forEach((col, idx) => {
    base[col] = overrides[col] !== undefined ? overrides[col] : (idx * 0.1).toFixed(2);
  });
  return base;
};

test('CSV helper validates valid CSV, detects missing columns, missing values, and non-numeric cells', () => {
  // 1. Valid CSV template
  const template = generateCsvTemplateContent();
  const parsedTemplate = parseCsvTextForBatch(template);
  assert.equal(parsedTemplate.isValid, true);
  assert.equal(parsedTemplate.transactions.length, 1);
  assert.equal(parsedTemplate.hadTargetColumn, false);
  assert.equal('Class' in parsedTemplate.transactions[0], false);

  // 2. Valid multi-row CSV with Class included -> Class stripped & noted
  const headerWithClass = [...REQUIRED_TRANSACTION_FEATURES, 'Class'].join(',');
  const row1 = [...REQUIRED_TRANSACTION_FEATURES.map(() => '1.0'), '0'].join(',');
  const row2 = [...REQUIRED_TRANSACTION_FEATURES.map(() => '-2.5'), '1'].join(',');
  const multiParsed = parseCsvTextForBatch(`${headerWithClass}\n${row1}\n${row2}`);
  assert.equal(multiParsed.isValid, true);
  assert.equal(multiParsed.hadTargetColumn, true);
  assert.equal(multiParsed.transactions.length, 2);
  assert.equal('Class' in multiParsed.transactions[0], false);

  // 3. Missing column (drop V14)
  const missingHeaders = REQUIRED_TRANSACTION_FEATURES.filter((c) => c !== 'V14').join(',');
  const missingRow = REQUIRED_TRANSACTION_FEATURES.filter((c) => c !== 'V14').map(() => '0').join(',');
  const missingColRes = parseCsvTextForBatch(`${missingHeaders}\n${missingRow}`);
  assert.equal(missingColRes.isValid, false);
  assert.deepEqual(missingColRes.missingColumns, ['V14']);

  // 4. Missing cell value -> row-level error, never silently dropped
  const header = REQUIRED_TRANSACTION_FEATURES.join(',');
  const missingCellRow = REQUIRED_TRANSACTION_FEATURES.map((c) => (c === 'Amount' ? '' : '0.5')).join(',');
  const missingValRes = parseCsvTextForBatch(`${header}\n${row1.replace(/,0$/, '')}\n${missingCellRow}`);
  assert.equal(missingValRes.isValid, false);
  assert.ok(missingValRes.validationErrors.some((e) => e.rowNumber === 3 && e.column === 'Amount'));

  // 5. Non-numeric cell value -> row-level error
  const badNumRow = REQUIRED_TRANSACTION_FEATURES.map((c) => (c === 'V7' ? 'abc' : '0.5')).join(',');
  const badNumRes = parseCsvTextForBatch(`${header}\n${badNumRow}`);
  assert.equal(badNumRes.isValid, false);
  assert.equal(badNumRes.validationErrors[0].column, 'V7');
  assert.match(badNumRes.validationErrors[0].message, /Non-numeric/);
});

test('Batch CSV export excludes target Class and transaction form validator catches bad edits', () => {
  const tx = buildRowValues({ Time: '100', Amount: '250.5' });
  const exportCsv = buildBatchExportCsv(
    [tx],
    [{ row_index: 0, prediction: 1, fraud_probability: 0.91, risk_level: 'HIGH' }],
    'xgboost'
  );
  const [outHeader, outRow] = exportCsv.trim().split('\n');
  const headers = outHeader.split(',');
  assert.equal(headers.includes('Class'), false);
  assert.equal(headers.includes('predicted_class'), true);
  assert.equal(headers.includes('fraud_probability'), true);
  assert.equal(headers.includes('risk_level'), true);
  assert.match(outRow, /Fraudulent,0.91,HIGH,xgboost$/);

  const validForm = validateTransactionFormValues(tx);
  assert.equal(validForm.isValid, true);
  assert.equal(validForm.numericFeatures.Amount, 250.5);

  const editedBadForm = validateTransactionFormValues({ ...tx, V3: 'not-a-number', Amount: '' });
  assert.equal(editedBadForm.isValid, false);
  assert.ok(editedBadForm.fieldErrors.V3);
  assert.ok(editedBadForm.fieldErrors.Amount);

  // Formula injection protection in exported CSV & safe filenames
  const injectionCsv = buildBatchExportCsv(
    [tx],
    [{ row_index: 0, prediction: 1, fraud_probability: 0.9, risk_level: '=CMD()' }],
    '+calc'
  );
  assert.match(injectionCsv, /'=CMD\(\)/);
  assert.match(injectionCsv, /'\+calc/);
  assert.equal(sanitizeExportFileName('../../bad file.csv'), '.._.._bad_file.csv');
});
