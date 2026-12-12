import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';
import { fetchSampleTransaction } from '../../services/predictionService';
import {
  PCA_FEATURES,
  createEmptyTransactionValues,
  validateTransactionFormValues
} from '../../utils/transactionSchema';
import ErrorAlert from '../common/ErrorAlert';

const SingleTransactionForm = ({
  selectedModel,
  selectedModelDisplayName,
  onSubmitPrediction,
  isSubmitting,
  onResetAll,
  formValues,
  setFormValues
}) => {
  const [pcaExpanded, setPcaExpanded] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [sampleInfo, setSampleInfo] = useState(null);
  const [loadingSampleType, setLoadingSampleType] = useState(null);
  const [sampleError, setSampleError] = useState(null);

  const handleFieldChange = (field, value) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleLoadSample = async (sampleType) => {
    setLoadingSampleType(sampleType);
    setSampleError(null);
    setFieldErrors({});
    try {
      const response = await fetchSampleTransaction(sampleType);
      const sample = response.sample;
      const nextValues = createEmptyTransactionValues();
      for (const [key, val] of Object.entries(sample.features || {})) {
        nextValues[key] = String(val);
      }
      setFormValues(nextValues);
      setSampleInfo({
        sampleType: sample.sample_type,
        sampleIndex: sample.sample_index,
        totalAvailable: sample.total_available
      });
    } catch (err) {
      setSampleError(
        err.response?.data?.message ||
          err.message ||
          `Failed to load ${sampleType} sample transaction from backend.`
      );
    } finally {
      setLoadingSampleType(null);
    }
  };

  const handleReset = () => {
    setFormValues(createEmptyTransactionValues());
    setFieldErrors({});
    setSampleInfo(null);
    setSampleError(null);
    if (onResetAll) onResetAll();
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const { isValid, fieldErrors: errors, numericFeatures } =
      validateTransactionFormValues(formValues);

    if (!isValid) {
      setFieldErrors(errors);
      if (PCA_FEATURES.some((f) => Boolean(errors[f]))) {
        setPcaExpanded(true);
      }
      return;
    }

    setFieldErrors({});
    onSubmitPrediction(numericFeatures);
  };

  const pcaErrorCount = PCA_FEATURES.filter((f) => Boolean(fieldErrors[f])).length;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Transaction Feature Input</h2>
          <p className="card-subtitle">
            Provide <code>Time</code>, <code>Amount</code>, and anonymized PCA features{' '}
            <code>V1</code>&ndash;<code>V28</code>. Target <code>Class</code> is never required.
          </p>
        </div>

        <div className="btn-group">
          <button
            type="button"
            className="btn btn-legit"
            disabled={loadingSampleType !== null || isSubmitting}
            onClick={() => handleLoadSample('legitimate')}
          >
            {loadingSampleType === 'legitimate' ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <ShieldCheck size={14} />
            )}
            <span>Load Sample Legitimate Transaction</span>
          </button>

          <button
            type="button"
            className="btn btn-fraud"
            disabled={loadingSampleType !== null || isSubmitting}
            onClick={() => handleLoadSample('fraudulent')}
          >
            {loadingSampleType === 'fraudulent' ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <ShieldAlert size={14} />
            )}
            <span>Load Sample Fraudulent Transaction</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={sampleError} />

      {sampleInfo ? (
        <div className="info-banner">
          Loaded real held-out <strong>{sampleInfo.sampleType}</strong> dataset sample (#
          {sampleInfo.sampleIndex + 1} of {sampleInfo.totalAvailable.toLocaleString()}).{' '}
          <code>Class</code> was excluded before loading; you can inspect or edit any feature below.
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid-2">
          <div className="field-group">
            <label htmlFor="tx-Time" className="field-label">
              Transaction Time (seconds elapsed)
            </label>
            <input
              id="tx-Time"
              type="number"
              step="any"
              placeholder="e.g. 406"
              className={`text-input${fieldErrors.Time ? ' input-error' : ''}`}
              value={formValues.Time}
              onChange={(e) => handleFieldChange('Time', e.target.value)}
            />
            {fieldErrors.Time ? (
              <span className="field-error-text">{fieldErrors.Time}</span>
            ) : null}
          </div>

          <div className="field-group">
            <label htmlFor="tx-Amount" className="field-label">
              Transaction Amount
            </label>
            <input
              id="tx-Amount"
              type="number"
              step="any"
              placeholder="e.g. 149.62"
              className={`text-input${fieldErrors.Amount ? ' input-error' : ''}`}
              value={formValues.Amount}
              onChange={(e) => handleFieldChange('Amount', e.target.value)}
            />
            {fieldErrors.Amount ? (
              <span className="field-error-text">{fieldErrors.Amount}</span>
            ) : null}
          </div>
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className="collapsible-toggle"
            aria-expanded={pcaExpanded}
            onClick={() => setPcaExpanded((prev) => !prev)}
          >
            <span>
              Advanced PCA Features (V1&ndash;V28)
              {pcaErrorCount > 0 ? ` — ${pcaErrorCount} invalid/missing` : ''}
            </span>
            {pcaExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {pcaExpanded ? (
            <div className="pca-grid">
              {PCA_FEATURES.map((feature) => (
                <div key={feature} className="field-group">
                  <label htmlFor={`tx-${feature}`} className="field-label">
                    {feature}
                  </label>
                  <input
                    id={`tx-${feature}`}
                    type="number"
                    step="any"
                    placeholder="0.0"
                    className={`text-input${fieldErrors[feature] ? ' input-error' : ''}`}
                    value={formValues[feature]}
                    onChange={(e) => handleFieldChange(feature, e.target.value)}
                  />
                  {fieldErrors[feature] ? (
                    <span className="field-error-text">{fieldErrors[feature]}</span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="toolbar-row">
          <div className="kpi-note">
            Target model:{' '}
            <strong>{selectedModelDisplayName || selectedModel || 'None selected'}</strong>
          </div>

          <div className="btn-group">
            <button
              type="button"
              className="btn"
              onClick={handleReset}
              disabled={isSubmitting}
            >
              <RotateCcw size={14} />
              <span>Reset Form</span>
            </button>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={!selectedModel || isSubmitting}
            >
              {isSubmitting ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Play size={14} />
              )}
              <span>{isSubmitting ? 'Scoring Transaction...' : 'Run Fraud Prediction'}</span>
            </button>
          </div>
        </div>
      </form>
    </section>
  );
};

export default SingleTransactionForm;
