const { DATASET_FEATURES, TARGET_COLUMN } = require('../utils/constants');

const MAX_CSV_BYTES = 5 * 1024 * 1024;
const MAX_CSV_ROWS = 10000;

const parseCsvLine = (line) => {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
};

const buildCsvError = (message, validationErrors = []) => {
  const err = new Error(message);
  err.statusCode = 400;
  if (validationErrors.length > 0) {
    err.validationErrors = validationErrors;
  }
  return err;
};

/**
 * Parses and validates CSV text for batch inference.
 * Never silently drops invalid rows; reports row-level errors instead.
 */
const parseAndValidateCsvText = (csvText) => {
  if (typeof csvText !== 'string' || !csvText.trim()) {
    throw buildCsvError('Uploaded CSV content is empty.');
  }

  const byteSize = Buffer.byteLength(csvText, 'utf8');
  if (byteSize > MAX_CSV_BYTES) {
    const err = new Error('CSV payload exceeds maximum allowed size of 5 MB.');
    err.statusCode = 413;
    throw err;
  }

  const normalized = csvText.replace(/^\uFEFF/, '');
  const rawLines = normalized.split(/\r?\n/).filter((line) => line.trim().length > 0);

  if (rawLines.length < 2) {
    throw buildCsvError('CSV must include a header row and at least one transaction row.');
  }

  const headers = parseCsvLine(rawLines[0]);
  const headerIndexMap = new Map();
  headers.forEach((col, idx) => {
    if (col) headerIndexMap.set(col, idx);
  });

  const missingColumns = DATASET_FEATURES.filter((col) => !headerIndexMap.has(col));
  if (missingColumns.length > 0) {
    throw buildCsvError(
      `CSV is missing required column(s): ${missingColumns.join(', ')}`,
      [{ rowNumber: 1, column: missingColumns[0], message: `Missing columns: ${missingColumns.join(', ')}` }]
    );
  }

  const dataLines = rawLines.slice(1);
  if (dataLines.length > MAX_CSV_ROWS) {
    throw buildCsvError(`CSV contains ${dataLines.length} rows, exceeding maximum limit of ${MAX_CSV_ROWS} rows.`);
  }

  const transactions = [];
  const validationErrors = [];
  const hadTargetColumn = headerIndexMap.has(TARGET_COLUMN);

  for (let rowIdx = 0; rowIdx < dataLines.length; rowIdx += 1) {
    const rowNumber = rowIdx + 2; // 1-indexed including header row
    const cells = parseCsvLine(dataLines[rowIdx]);

    if (cells.length !== headers.length) {
      validationErrors.push({
        rowNumber,
        column: 'ROW',
        message: `Expected ${headers.length} columns but found ${cells.length}.`
      });
      if (validationErrors.length >= 25) break;
      continue;
    }

    const rowObj = {};
    let rowHasError = false;

    for (const feature of DATASET_FEATURES) {
      const colIdx = headerIndexMap.get(feature);
      const rawVal = cells[colIdx];
      if (rawVal === undefined || rawVal === '') {
        validationErrors.push({
          rowNumber,
          column: feature,
          message: 'Missing value'
        });
        rowHasError = true;
      } else {
        const numericVal = Number(rawVal);
        if (!Number.isFinite(numericVal)) {
          validationErrors.push({
            rowNumber,
            column: feature,
            message: `Invalid non-numeric value '${rawVal}'`
          });
          rowHasError = true;
        } else {
          rowObj[feature] = numericVal;
        }
      }

      if (validationErrors.length >= 25) break;
    }

    if (validationErrors.length >= 25) break;
    if (!rowHasError) {
      transactions.push(rowObj);
    }
  }

  if (validationErrors.length > 0) {
    throw buildCsvError(
      `CSV validation failed with ${validationErrors.length} error(s). Please correct the highlighted rows and re-upload.`,
      validationErrors
    );
  }

  return {
    transactions,
    rowCount: transactions.length,
    hadTargetColumn,
    byteSize
  };
};

module.exports = {
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  parseAndValidateCsvText
};
