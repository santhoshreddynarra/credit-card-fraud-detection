import React from 'react';
import PageHeader from '../components/PageHeader';
import ServiceStatusPanel from '../components/ServiceStatusPanel';
import { useSystemHealth } from '../hooks/useSystemHealth';

const DashboardPage = () => {
  const { health, loading, error, refreshHealth } = useSystemHealth();

  return (
    <div>
      <PageHeader
        title="FraudShield Overview"
        description="Full-stack MERN + FastAPI foundation for credit card fraud detection."
        action={
          <button type="button" className="btn" onClick={refreshHealth} disabled={loading}>
            {loading ? 'Checking Services...' : 'Refresh Health'}
          </button>
        }
      />

      {error ? (
        <div className="alert-banner" role="alert">
          Backend connection error: {error}
        </div>
      ) : null}

      <ServiceStatusPanel health={health} loading={loading} error={error} />

      <section className="card-grid" aria-label="Analytics Summary">
        <div className="card">
          <div className="metric-label">Scored Transactions</div>
          <div className="metric-value">&mdash;</div>
          <div className="metric-note">Populates after Phase 2 model inference</div>
        </div>
        <div className="card">
          <div className="metric-label">Flagged Fraud Cases</div>
          <div className="metric-value">&mdash;</div>
          <div className="metric-note">No synthetic or hardcoded counts</div>
        </div>
        <div className="card">
          <div className="metric-label">Active ML Models</div>
          <div className="metric-value">
            {health?.mlService?.details?.available_models?.length ?? 0}
          </div>
          <div className="metric-note">Trained models will register in Phase 2</div>
        </div>
        <div className="card">
          <div className="metric-label">Inference Features</div>
          <div className="metric-value">
            {health?.mlService?.details?.expected_feature_count ?? 30}
          </div>
          <div className="metric-note">Time, V1&ndash;V28 (PCA), Amount</div>
        </div>
      </section>

      <section className="two-col-grid">
        <article className="card">
          <h2 className="card-title">Dataset Contract (Kaggle Credit Card Fraud)</h2>
          <p className="card-subtitle">
            Strict separation between inference inputs and target labels is enforced across all services.
          </p>
          <ul className="schema-list">
            <li>
              <code>Time</code> &amp; <code>Amount</code>: Primary non-anonymized numeric attributes.
            </li>
            <li>
              <code>V1</code>&ndash;<code>V28</code>: Anonymized PCA-transformed components.
            </li>
            <li>
              <code>Class</code>: Target label (<code>0</code> = Legitimate, <code>1</code> = Fraudulent);
              never required or accepted as an inference input.
            </li>
          </ul>
        </article>

        <article className="card">
          <h2 className="card-title">Service Request Flow</h2>
          <p className="card-subtitle">
            Decoupled three-tier architecture ready for ML pipeline integration.
          </p>
          <ul className="schema-list">
            <li>React SPA communicates exclusively with the Express REST API.</li>
            <li>Express validates requests, stores metadata in MongoDB, and calls FastAPI.</li>
            <li>FastAPI hosts Scikit-learn / XGBoost preprocessing and inference modules.</li>
          </ul>
        </article>
      </section>
    </div>
  );
};

export default DashboardPage;
