const DATASET_FEATURES = [
  'Time',
  ...Array.from({ length: 28 }, (_, index) => `V${index + 1}`),
  'Amount'
];

const TARGET_COLUMN = 'Class';

const RISK_LEVELS = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH'
};

const MODEL_NAME_REGEX = /^[a-z0-9_]{1,64}$/;

module.exports = {
  DATASET_FEATURES,
  TARGET_COLUMN,
  RISK_LEVELS,
  MODEL_NAME_REGEX
};
