import React from 'react';
import PageHeader from '../components/PageHeader';
import EmptyStateCard from '../components/EmptyStateCard';

const ModelComparisonPage = () => {
  return (
    <div>
      <PageHeader
        title="Model Performance Comparison"
        description="Compare trained Scikit-learn and XGBoost fraud detection models."
      />
      <EmptyStateCard
        title="No Model Benchmarks Available Yet"
        description="Training, cross-validation, and precision-recall/ROC-AUC metrics will populate automatically from real evaluation artifacts in Phase 2."
      />
    </div>
  );
};

export default ModelComparisonPage;
