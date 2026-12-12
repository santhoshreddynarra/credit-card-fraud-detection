import React from 'react';
import PageHeader from '../components/PageHeader';
import EmptyStateCard from '../components/EmptyStateCard';

const PredictPage = () => {
  return (
    <div>
      <PageHeader
        title="Single Transaction Prediction"
        description="Evaluate fraud probability and risk level for an individual transaction."
      />
      <EmptyStateCard
        title="Inference Pipeline Scheduled for Phase 2"
        description="Once trained models are registered in the FastAPI ML service, this view will accept Time, V1–V28 (anonymized PCA features), and Amount (excluding Class) and return real model predictions."
      />
    </div>
  );
};

export default PredictPage;
