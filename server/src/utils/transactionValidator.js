const { DATASET_FEATURES, MODEL_NAME_REGEX, TARGET_COLUMN } = require('../utils/constants');

const createValidationError = (message, validationErrors = null) => {
  const error = new Error(message);
  error.statusCode = 400;
  if (validationErrors) {
    error.validationErrors = validationErrors;
  }
  return error;
};

const extractModelName = (body) => {
  const raw = body?.model_name ?? body?.modelName;
  if (typeof raw !== 'string' || !raw.trim()) {
    throw createValidationError('model_name is required and must be a non-empty string.');
  }
  const trimmed = raw.trim();
  if (!MODEL_NAME_REGEX.test(trimmed)) {
    throw createValidationError(
      'Invalid model_name format. Allowed characters: lowercase letters, digits, underscores.'
    );
  }
  return trimmed;
};

const extractAndValidateFeatures = (rawRecord, rowLabel = 'Transaction', rowNumber = null) => {
  if (!rawRecord || typeof rawRecord !== 'object' || Array.isArray(rawRecord)) {
    throw createValidationError(`${rowLabel} must be a JSON object containing Time, V1-V28, and Amount.`);
  }

  const sanitized = {};
  const missing = [];
  const invalid = [];

  for (const feature of DATASET_FEATURES) {
    if (!(feature in rawRecord) || rawRecord[feature] === null || rawRecord[feature] === '') {
      missing.push(feature);
      continue;
    }

    const numericValue = Number(rawRecord[feature]);
    if (typeof rawRecord[feature] === 'boolean' || !Number.isFinite(numericValue)) {
      invalid.push(feature);
      continue;
    }

    sanitized[feature] = numericValue;
  }

  if (missing.length > 0 || invalid.length > 0) {
    const parts = [];
    const errors = [];
    if (missing.length > 0) {
      parts.push(`missing required feature(s): ${missing.join(', ')}`);
      missing.forEach((col) => errors.push({ rowNumber, column: col, message: 'Missing value' }));
    }
    if (invalid.length > 0) {
      parts.push(`non-numeric or non-finite value(s) for feature(s): ${invalid.join(', ')}`);
      invalid.forEach((col) => errors.push({ rowNumber, column: col, message: 'Invalid numeric value' }));
    }
    throw createValidationError(`${rowLabel} has ${parts.join(' and ')}`, errors);
  }

  // Ensure Class is never forwarded as a prediction input
  delete sanitized[TARGET_COLUMN];
  return sanitized;
};

const extractOptionalThreshold = (body) => {
  if (!body || body.threshold === undefined || body.threshold === null || body.threshold === '') {
    return null;
  }
  if (typeof body.threshold === 'boolean') {
    throw createValidationError('threshold must be a finite number strictly between 0 and 1.');
  }
  const parsed = Number(body.threshold);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= 1) {
    throw createValidationError('threshold must be a finite number strictly between 0 and 1.');
  }
  return parsed;
};

const validateSingleTransactionPayload = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createValidationError('Request body must be a JSON object.');
  }

  const modelName = extractModelName(body);
  const threshold = extractOptionalThreshold(body);
  const featureSource =
    body.features && typeof body.features === 'object' && !Array.isArray(body.features)
      ? body.features
      : body;

  const features = extractAndValidateFeatures(featureSource, 'Transaction');
  return {
    model_name: modelName,
    ...(threshold !== null ? { threshold } : {}),
    ...features
  };
};

const validateBatchTransactionsPayload = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createValidationError('Request body must be a JSON object.');
  }

  const modelName = extractModelName(body);
  const threshold = extractOptionalThreshold(body);
  if (!Array.isArray(body.transactions) || body.transactions.length === 0) {
    throw createValidationError('transactions must be a non-empty array of transaction objects.');
  }

  if (body.transactions.length > 10000) {
    throw createValidationError('Batch size exceeds maximum limit of 10,000 transactions per request.');
  }

  const validatedTransactions = body.transactions.map((tx, idx) =>
    extractAndValidateFeatures(tx, `Transaction row ${idx + 1}`, idx + 1)
  );

  return {
    model_name: modelName,
    ...(threshold !== null ? { threshold } : {}),
    transactions: validatedTransactions
  };
};

module.exports = {
  extractModelName,
  extractOptionalThreshold,
  validateSingleTransactionPayload,
  validateBatchTransactionsPayload
};
