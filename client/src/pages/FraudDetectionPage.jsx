import React, { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import ModelSelector from '../components/models/ModelSelector';
import ModelMetricsSummary from '../components/models/ModelMetricsSummary';
import ErrorAlert from '../components/common/ErrorAlert';
import SingleTransactionForm from '../components/detection/SingleTransactionForm';
import SinglePredictionResult from '../components/detection/SinglePredictionResult';
import BatchCsvUpload from '../components/detection/BatchCsvUpload';
import BatchPredictionResults from '../components/detection/BatchPredictionResults';
import { useModels } from '../context/ModelContext';
import { submitBatchPrediction, submitSinglePrediction } from '../services/predictionService';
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

  const [uploadedBatchRows, setUploadedBatchRows] = useState([]);
  const [batchResult, setBatchResult] = useState(null);
  const [batchError, setBatchError] = useState(null);
  const [submittingBatch, setSubmittingBatch] = useState(false);

  const [thresholdMode, setThresholdMode] = useState('default');
  const [customThreshold, setCustomThreshold] = useState('0.5');

  const { selectedModel, selectedModelSummary, selectedModelDetails } = useModels();
  const backendDefaultThreshold = selectedModelSummary?.decision_threshold ?? 0.5;

  const resolvedOverrideThreshold = (() => {
    if (thresholdMode === 'default') return null;
    if (thresholdMode === 'custom') {
      const parsed = Number(customThreshold);
      return Number.isFinite(parsed) && parsed > 0 && parsed < 1 ? parsed : null;
    }
    const parsedPreset = Number(thresholdMode);
    return Number.isFinite(parsedPreset) && parsedPreset > 0 && parsedPreset < 1 ? parsedPreset : null;
  })();

  const handleSinglePredict = async (numericFeatures) => {
    if (!selectedModel || submittingSingle) return;
    if (thresholdMode === 'custom' && resolvedOverrideThreshold === null) {
      setSingleError('Custom decision threshold must be a finite number strictly between 0 and 1.');
      return;
    }
    setSubmittingSingle(true);
    setSingleError(null);

    try {
      const response = await submitSinglePrediction(
        selectedModel,
        numericFeatures,
        generateSubmissionId(),
        resolvedOverrideThreshold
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

  const handleRunBatch = async ({ fileName, fileSizeBytes, transactions }) => {
    if (!selectedModel || submittingBatch) return;
    if (thresholdMode === 'custom' && resolvedOverrideThreshold === null) {
      setBatchError('Custom decision threshold must be a finite number strictly between 0 and 1.');
      return;
    }
    setSubmittingBatch(true);
    setBatchError(null);
    setUploadedBatchRows(transactions);

    try {
      const response = await submitBatchPrediction(
        selectedModel,
        {
          fileName,
          fileSizeBytes,
          transactions,
          threshold: resolvedOverrideThreshold
        },
        generateSubmissionId()
      );
      setBatchResult(response.data);
    } catch (err) {
      setBatchResult(null);
      setBatchError(
        err.response?.data?.message ||
          err.message ||
          'Batch prediction failed.'
      );
    } finally {
      setSubmittingBatch(false);
    }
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

      <section className="card" style={{ marginBottom: '1.15rem' }} aria-label="Decision Threshold Configuration">
        <div className="toolbar-row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
          <div>
            <strong style={{ fontSize: '0.9rem' }}>Classification Decision Threshold</strong>
            <div className="kpi-note">
              Backend default for selected model: <code>{backendDefaultThreshold}</code>. Lowering
              threshold increases fraud recall at the cost of more false positives (model probabilities
              from class-weighted training are uncalibrated).
            </div>
          </div>

          <div className="model-selector-controls" style={{ gap: '0.5rem' }}>
            <label htmlFor="fraudshield-threshold-mode" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              Active Cutoff:
            </label>
            <select
              id="fraudshield-threshold-mode"
              className="select-input"
              style={{ minWidth: '230px' }}
              value={thresholdMode}
              onChange={(e) => setThresholdMode(e.target.value)}
            >
              <option value="default">Backend Default ({backendDefaultThreshold})</option>
              <option value="0.35">0.35 — RF CV Best-F1 Validation Cutoff</option>
              <option value="0.25">0.25 — High-Recall Screening Cutoff</option>
              <option value="0.95">0.95 — LR Precision Calibration Cutoff</option>
              <option value="custom">Custom Threshold (0.01 - 0.99)</option>
            </select>

            {thresholdMode === 'custom' ? (
              <input
                aria-label="Custom decision threshold"
                type="number"
                min="0.01"
                max="0.99"
                step="0.01"
                className="text-input"
                style={{ width: '96px' }}
                value={customThreshold}
                onChange={(e) => setCustomThreshold(e.target.value)}
              />
            ) : null}
          </div>
        </div>
      </section>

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
        <>
          <ErrorAlert message={batchError} />

          <BatchCsvUpload
            selectedModel={selectedModel}
            selectedModelDisplayName={selectedModelSummary?.display_name}
            onRunBatchPrediction={handleRunBatch}
            isSubmitting={submittingBatch}
            onClearResults={() => {
              setBatchResult(null);
              setBatchError(null);
              setUploadedBatchRows([]);
            }}
          />

          <BatchPredictionResults
            batchResult={batchResult}
            uploadedTransactions={uploadedBatchRows}
          />
        </>
      )}

      <div style={{ marginTop: '1.35rem' }}>
        <ModelMetricsSummary modelDetails={selectedModelDetails} />
      </div>
    </div>
  );
};

export default FraudDetectionPage;
