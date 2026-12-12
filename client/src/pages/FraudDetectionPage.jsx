import React, { useState } from 'react';
import { FileSpreadsheet, FileText, Info } from 'lucide-react';
import ModelSelector from '../components/models/ModelSelector';
import ModelMetricsSummary from '../components/models/ModelMetricsSummary';
import EmptyStateCard from '../components/common/EmptyStateCard';
import ErrorAlert from '../components/common/ErrorAlert';
import SingleTransactionForm from '../components/detection/SingleTransactionForm';
import SinglePredictionResult from '../components/detection/SinglePredictionResult';
import { useModels } from '../context/ModelContext';
import { submitSinglePrediction } from '../services/predictionService';
import {
  createEmptyTransactionValues,
  generateSubmissionId
} from '../utils/transactionSchema';

const FraudDetectionPage = () => {
  const [mode, setMode] = useState('single');
  const [formValues, setFormValues] = useState(() => createEmptyTransactionValues());
  const [singleResult, setSingleResult] = useState(null);
  const [singleError, setSingleError] = useState(null);
  const [submittingSingle, setSubmittingSingle] = useState(false);

  const { selectedModel, selectedModelSummary, selectedModelDetails } = useModels();

  const handleSinglePredict = async (numericFeatures) => {
    if (!selectedModel || submittingSingle) return;
    setSubmittingSingle(true);
    setSingleError(null);

    try {
      const response = await submitSinglePrediction(
        selectedModel,
        numericFeatures,
        generateSubmissionId()
      );
      setSingleResult(response.data);
    } catch (err) {
      setSingleResult(null);
      setSingleError(
        err.response?.data?.message ||
          err.message ||
          'Single transaction prediction failed.'
      );
    } finally {
      setSubmittingSingle(false);
    }
  };

  const handleResetSingle = () => {
    setFormValues(createEmptyTransactionValues());
    setSingleResult(null);
    setSingleError(null);
  };

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-intro-title">Fraud Risk Scoring Workspace</h2>
          <p className="page-intro-desc">
            Select a trained model and run real-time single-transaction scoring or batch CSV analysis.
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
            <h3 className="mode-option-title">Single Transaction</h3>
            <p className="mode-option-desc">
              Score an individual transaction via <code>POST /api/predictions/single</code>.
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
            <h3 className="mode-option-title">Batch CSV Prediction</h3>
            <p className="mode-option-desc">
              Upload transaction CSV files via <code>POST /api/predictions/batch</code>.
            </p>
          </div>
        </button>
      </section>

      {mode === 'single' ? (
        <>
          <ErrorAlert message={singleError} />

          <SingleTransactionForm
            selectedModel={selectedModel}
            selectedModelDisplayName={selectedModelSummary?.display_name}
            onSubmitPrediction={handleSinglePredict}
            isSubmitting={submittingSingle}
            onResetAll={() => {
              setSingleResult(null);
              setSingleError(null);
            }}
            formValues={formValues}
            setFormValues={setFormValues}
          />

          <SinglePredictionResult
            result={singleResult}
            onResetForm={handleResetSingle}
            onTestNewTransaction={handleResetSingle}
          />
        </>
      ) : (
        <section className="card" style={{ marginBottom: '1.35rem' }}>
          <EmptyStateCard
            icon={Info}
            title="Batch CSV Upload UI Loading Next"
            description="Batch CSV template download, validation, preview, filtering, and export are added in the next milestone."
          />
        </section>
      )}

      <div style={{ marginTop: '1.35rem' }}>
        <ModelMetricsSummary modelDetails={selectedModelDetails} />
      </div>
    </div>
  );
};

export default FraudDetectionPage;
