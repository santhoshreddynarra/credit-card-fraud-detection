import React from 'react';
import { PlusCircle, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';

const riskBadgeVariant = (riskLevel) => {
  if (riskLevel === 'HIGH') return 'error';
  if (riskLevel === 'MEDIUM') return 'warn';
  return 'ok';
};

const SinglePredictionResult = ({ result, onResetForm, onTestNewTransaction }) => {
  if (!result) return null;

  const isFraud = Boolean(result.is_fraud || result.prediction === 1);
  const probabilityPct = `${(Number(result.fraud_probability || 0) * 100).toFixed(2)}%`;
  const probWidth = `${Math.min(Math.max(Number(result.fraud_probability || 0) * 100, 0), 100)}%`;

  return (
    <section className="card" style={{ marginTop: '1.35rem' }} aria-label="Single Prediction Result">
      <div className={`result-banner ${isFraud ? 'fraud' : 'legit'}`}>
        <div className="result-banner-main">
          {isFraud ? <ShieldAlert size={28} /> : <ShieldCheck size={28} />}
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
              {isFraud ? 'Fraudulent Transaction Detected' : 'Legitimate Transaction'}
            </h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem' }}>
              Predicted class: <strong>{result.prediction}</strong> (
              {isFraud ? 'Fraudulent' : 'Legitimate'}) &bull; Selected model:{' '}
              <strong>{result.display_name || result.model_name}</strong>
            </p>
          </div>
        </div>

        <div className="btn-group">
          <StatusBadge label={`Risk: ${result.risk_level}`} variant={riskBadgeVariant(result.risk_level)} />
          <StatusBadge
            label={result.persisted ? 'Saved to History' : 'History DB Offline'}
            variant={result.persisted ? 'info' : 'neutral'}
          />
        </div>
      </div>

      <div className="kpi-grid" style={{ marginBottom: '1rem' }}>
        <div className="kpi-card">
          <span className="kpi-label">Predicted Outcome</span>
          <div className={`kpi-value ${isFraud ? 'red' : 'green'}`}>
            {isFraud ? 'Fraudulent' : 'Legitimate'}
          </div>
          <div className="kpi-note">Decision threshold: {result.threshold ?? 0.5}</div>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Fraud Probability</span>
          <div className="kpi-value">{probabilityPct}</div>
          <div className="prob-bar-track">
            <div
              className={`prob-bar-fill ${result.risk_level || 'LOW'}`}
              style={{ width: probWidth }}
            />
          </div>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Risk Level</span>
          <div className="kpi-value">{result.risk_level}</div>
          <div className="kpi-note">Configurable demonstration risk tier</div>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Selected Model</span>
          <div className="kpi-value" style={{ fontSize: '1.15rem' }}>
            {result.display_name || result.model_name}
          </div>
          <div className="kpi-note">
            Model ID: <code>{result.model_name}</code>
          </div>
        </div>
      </div>

      <div className="info-banner" style={{ marginBottom: '1rem' }}>
        {result.risk_thresholds_note ||
          'Demonstration risk thresholds (LOW < 0.3, MEDIUM 0.3–0.7, HIGH >= 0.7) are configurable for demonstration purposes and do not represent universal banking standards.'}
      </div>

      <div className="btn-group">
        <button type="button" className="btn" onClick={onResetForm}>
          <RotateCcw size={14} />
          <span>Reset Form</span>
        </button>

        <button type="button" className="btn btn-primary" onClick={onTestNewTransaction}>
          <PlusCircle size={14} />
          <span>Test New Transaction</span>
        </button>
      </div>
    </section>
  );
};

export default SinglePredictionResult;
