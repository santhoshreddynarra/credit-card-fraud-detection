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

module.exports = {
  DATASET_FEATURES,
  TARGET_COLUMN,
  RISK_LEVELS
};
