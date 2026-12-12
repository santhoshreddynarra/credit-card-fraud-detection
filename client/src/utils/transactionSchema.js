export const PCA_FEATURES = Array.from({ length: 28 }, (_, idx) => `V${idx + 1}`);

export const REQUIRED_TRANSACTION_FEATURES = ['Time', ...PCA_FEATURES, 'Amount'];

export const createEmptyTransactionValues = () => {
  const values = {};
  for (const feature of REQUIRED_TRANSACTION_FEATURES) {
    values[feature] = '';
  }
  return values;
};

export const validateTransactionFormValues = (values) => {
  const fieldErrors = {};
  const numericFeatures = {};

  for (const feature of REQUIRED_TRANSACTION_FEATURES) {
    const raw = values?.[feature];
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      fieldErrors[feature] = 'Required';
      continue;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      fieldErrors[feature] = 'Must be a finite number';
      continue;
    }

    numericFeatures[feature] = parsed;
  }

  return {
    isValid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
    numericFeatures
  };
};

export const generateSubmissionId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};
