import React, { useState } from 'react';
import { FileSpreadsheet, FileText, Info } from 'lucide-react';
import ModelSelector from '../components/models/ModelSelector';
import ModelMetricsSummary from '../components/models/ModelMetricsSummary';
import EmptyStateCard from '../components/common/EmptyStateCard';
import { useModels } from '../context/ModelContext';

const FEATURE_NAMES = [
  'Time',
  ...Array.from({ length: 28 }, (_, idx) => `V${idx + 1}`),
  'Amount'
];

const FraudDetectionPage = () => {
  const [mode, setMode] = useState('single');
  const { selectedModel, selectedModelSummary, selectedModelDetails } = useModels();

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-intro-title">Fraud Risk Scoring Workspace</h2>
          <p className="page-intro-desc">
            Select a trained model and choose between single-transaction evaluation or CSV batch scoring.
          </p>
        </div>
      </div>

      <ModelSelector />

      <section className="mode-tabs" aria-label="Fraud Detection Input Modes">
        <button
          type="button"
          className={`mode-option-card${mode === 'single' ? ' active' : ''}`}
          onClick={() => setMode('single')}
        >
          <div className="kpi-icon-box blue" style={{ flexShrink: 0 }}>
            <FileText size={18} />
          </div>
          <div>
            <h3 className="mode-option-title">1. Single Transaction</h3>
            <p className="mode-option-desc">
              Score an individual credit card transaction using <code>POST /api/predictions/single</code>.
            </p>
          </div>
        </button>

        <button
          type="button"
          className={`mode-option-card${mode === 'batch' ? ' active' : ''}`}
          onClick={() => setMode('batch')}
        >
          <div className="kpi-icon-box green" style={{ flexShrink: 0 }}>
            <FileSpreadsheet size={18} />
          </div>
          <div>
            <h3 className="mode-option-title">2. CSV Batch Upload</h3>
            <p className="mode-option-desc">
              Upload transaction CSV files for bulk fraud scoring using <code>POST /api/predictions/batch</code>.
            </p>
          </div>
        </button>
      </section>

      <section className="card" style={{ marginBottom: '1.35rem' }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {mode === 'single'
                ? 'Single Transaction Inference (Phase 5)'
                : 'CSV Batch Upload & Scoring (Phase 5)'}
            </h2>
            <p className="card-subtitle">
              Active model ready for scoring:{' '}
              <strong>
                {selectedModelSummary?.display_name || selectedModel || 'None selected'}
              </strong>
            </p>
          </div>
        </div>

        <EmptyStateCard
          icon={Info}
          title={
            mode === 'single'
              ? 'Single Transaction Form Scheduled for Phase 5'
              : 'CSV Batch Upload Workflow Scheduled for Phase 5'
          }
          description={
            mode === 'single'
              ? `Interactive input controls, sample presets, and live probability risk cards bound to '${
                  selectedModel || 'selected model'
                }' will be implemented in Phase 5.`
              : `Client-side CSV parsing, schema validation, and bulk scoring summaries bound to '${
                  selectedModel || 'selected model'
                }' will be implemented in Phase 5.`
          }
        />

        <div style={{ marginTop: '1.25rem' }}>
          <h3 style={{ margin: '0 0 0.3rem', fontSize: '0.92rem' }}>
            Required Inference Features (30 Columns)
          </h3>
          <p className="card-subtitle">
            <code>V1</code>&ndash;<code>V28</code> are anonymized PCA-transformed features. Target column{' '}
            <code>Class</code> is never required or used as an inference input.
          </p>
          <div className="feature-pill-list">
            {FEATURE_NAMES.map((feat) => (
              <span key={feat} className="feature-pill">
                {feat}
              </span>
            ))}
          </div>
        </div>
      </section>

      <ModelMetricsSummary modelDetails={selectedModelDetails} />
    </div>
  );
};

export default FraudDetectionPage;
