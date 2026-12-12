import { REQUIRED_TRANSACTION_FEATURES } from './transactionSchema.js';

export const MAX_CSV_BYTES = 5 * 1024 * 1024;
export const MAX_CSV_ROWS = 10000;

export const parseCsvLine = (line) => {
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

export const parseCsvTextForBatch = (csvText) => {
  if (typeof csvText !== 'string' || !csvText.trim()) {
    return {
      isValid: false,
      fatalError: 'The selected CSV file is empty.',
      missingColumns: [],
      validationErrors: [],
      transactions: [],
      rowCount: 0,
      hadTargetColumn: false
    };
  }

  const normalized = csvText.replace(/^\uFEFF/, '');
  const rawLines = normalized.split(/\r?\n/).filter((line) => line.trim().length > 0);

  if (rawLines.length < 2) {
    return {
      isValid: false,
      fatalError: 'CSV must contain a header row and at least one transaction row.',
      missingColumns: [],
      validationErrors: [],
      transactions: [],
      rowCount: 0,
      hadTargetColumn: false
    };
  }

  const headers = parseCsvLine(rawLines[0]);
  const headerIndexMap = new Map();
  headers.forEach((col, idx) => {
    if (col) headerIndexMap.set(col, idx);
  });

  const missingColumns = REQUIRED_TRANSACTION_FEATURES.filter((col) => !headerIndexMap.has(col));
  if (missingColumns.length > 0) {
    return {
      isValid: false,
      fatalError: `Missing required column(s): ${missingColumns.join(', ')}`,
      missingColumns,
      validationErrors: [
        {
          rowNumber: 1,
          column: missingColumns.join(', '),
          value: '—',
          message: 'Required header column(s) missing'
        }
      ],
      transactions: [],
      rowCount: 0,
      hadTargetColumn: headerIndexMap.has('Class')
    };
  }

  const dataLines = rawLines.slice(1);
  if (dataLines.length > MAX_CSV_ROWS) {
    return {
      isValid: false,
      fatalError: `CSV contains ${dataLines.length.toLocaleString()} rows, exceeding the maximum limit of ${MAX_CSV_ROWS.toLocaleString()} rows.`,
      missingColumns: [],
      validationErrors: [],
      transactions: [],
      rowCount: dataLines.length,
      hadTargetColumn: headerIndexMap.has('Class')
    };
  }

  const transactions = [];
  const validationErrors = [];
  const hadTargetColumn = headerIndexMap.has('Class');

  for (let rowIdx = 0; rowIdx < dataLines.length; rowIdx += 1) {
    const rowNumber = rowIdx + 2;
    const cells = parseCsvLine(dataLines[rowIdx]);

    if (cells.length !== headers.length) {
      validationErrors.push({
        rowNumber,
        column: 'ROW',
        value: `${cells.length} cells`,
        message: `Expected ${headers.length} columns but found ${cells.length}`
      });
      continue;
    }

    const rowObj = {};
    let rowHasError = false;

    for (const feature of REQUIRED_TRANSACTION_FEATURES) {
      const colIdx = headerIndexMap.get(feature);
      const rawVal = cells[colIdx];

      if (rawVal === undefined || rawVal === '') {
        validationErrors.push({
          rowNumber,
          column: feature,
          value: '(empty)',
          message: 'Missing value'
        });
        rowHasError = true;
        continue;
      }

      const numericVal = Number(rawVal);
      if (!Number.isFinite(numericVal)) {
        validationErrors.push({
          rowNumber,
          column: feature,
          value: rawVal,
          message: 'Non-numeric or non-finite value'
        });
        rowHasError = true;
        continue;
      }

      rowObj[feature] = numericVal;
    }

    if (!rowHasError) {
      transactions.push(rowObj);
    }
  }

  return {
    isValid: validationErrors.length === 0 && transactions.length > 0,
    fatalError:
      validationErrors.length > 0
        ? `Detected ${validationErrors.length} cell/row validation error(s). Invalid rows are not discarded; please fix the CSV and upload again.`
        : null,
    missingColumns: [],
    validationErrors,
    transactions,
    rowCount: dataLines.length,
    hadTargetColumn
  };
};

export const generateCsvTemplateContent = () => {
  const header = REQUIRED_TRANSACTION_FEATURES.join(',');
  const sampleRow = [
    0, -1.359807, -0.072781, 2.536347, 1.378155, -0.338321, 0.462388, 0.239599, 0.098698,
    0.363787, 0.090794, -0.5516, -0.617801, -0.99139, -0.311169, 1.468177, -0.470401,
    0.207971, 0.025791, 0.403993, 0.251412, -0.018307, 0.277838, -0.110474, 0.066928,
    0.128539, -0.189115, 0.133558, -0.021053, 149.62
  ].join(',');
  return `${header}\n${sampleRow}\n`;
};

const sanitizeCsvCell = (value) => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const str = String(value ?? '');
  const escaped = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped.replace(/"/g, '""')}"`;
  }
  return escaped;
};

export const sanitizeExportFileName = (fileName) => {
  const cleaned = String(fileName || 'batch').replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || 'batch';
};

export const buildBatchExportCsv = (transactions, predictions, modelName) => {
  const outputHeaders = [
    ...REQUIRED_TRANSACTION_FEATURES,
    'predicted_class',
    'predicted_label',
    'fraud_probability',
    'risk_level',
    'model_name'
  ];

  const lines = [outputHeaders.join(',')];
  predictions.forEach((pred, idx) => {
    const tx = transactions[pred.row_index ?? idx] || {};
    const featureCells = REQUIRED_TRANSACTION_FEATURES.map((col) => sanitizeCsvCell(tx[col] ?? ''));
    const label = pred.prediction === 1 ? 'Fraudulent' : 'Legitimate';
    const rowCells = [
      ...featureCells,
      sanitizeCsvCell(pred.prediction),
      sanitizeCsvCell(label),
      sanitizeCsvCell(pred.fraud_probability),
      sanitizeCsvCell(pred.risk_level),
      sanitizeCsvCell(modelName)
    ];
    lines.push(rowCells.join(','));
  });

  return `${lines.join('\n')}\n`;
};
