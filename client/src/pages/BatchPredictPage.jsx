import React from 'react';
import PageHeader from '../components/PageHeader';
import EmptyStateCard from '../components/EmptyStateCard';

const BatchPredictPage = () => {
  return (
    <div>
      <PageHeader
        title="Batch CSV Prediction"
        description="Upload transaction CSV files for bulk fraud scoring and risk summaries."
      />
      <EmptyStateCard
        title="Batch Scoring Scheduled for Phase 2"
        description="CSV upload validation, batch inference via FastAPI, and metadata persistence in MongoDB will be enabled once the ML pipeline is implemented."
      />
    </div>
  );
};

export default BatchPredictPage;
