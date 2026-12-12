import React from 'react';
import { API_BASE_URL } from '../services/api';
import ServiceConnectivityCard from '../components/dashboard/ServiceConnectivityCard';
import { useSystemHealth } from '../hooks/useSystemHealth';
import { useModels } from '../context/ModelContext';
import ErrorAlert from '../components/common/ErrorAlert';

const SettingsPage = () => {
  const { health, loading, error, refreshHealth } = useSystemHealth();
  const { loadErrors, selectedModel, selectedModelSummary } = useModels();
  const artifactErrors = Object.entries(loadErrors || {});

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-intro-title">Configuration & Diagnostics</h2>
          <p className="page-intro-desc">
            Environment wiring, backend service status, security guardrails, and demonstration risk
            thresholds.
          </p>
        </div>
      </div>

      <ServiceConnectivityCard
        health={health}
        loading={loading}
        error={error}
        onRefresh={refreshHealth}
      />

      {artifactErrors.length > 0 ? (
        <div style={{ marginTop: '1.25rem' }}>
          <ErrorAlert
            variant="warn"
            message={`Model registry reported artifact issues: ${artifactErrors
              .map(([name, msg]) => `${name}: ${msg}`)
              .join(' | ')}`}
          />
        </div>
      ) : null}

      <section className="grid-2" style={{ marginTop: '1.25rem' }}>
        <article className="card">
          <h2 className="card-title">Service Architecture & Deployment Targets</h2>
          <p className="card-subtitle">
            React communicates exclusively with the Express REST gateway; FastAPI remains internal.
          </p>
          <div className="model-metric-pills">
            <div className="mini-metric">
              <div className="mini-metric-label">Express Base URL</div>
              <div className="mini-metric-value" style={{ fontSize: '0.84rem' }}>
                <code>{API_BASE_URL || 'Not configured for production'}</code>
              </div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">Active Model</div>
              <div className="mini-metric-value" style={{ fontSize: '0.84rem' }}>
                {selectedModelSummary?.display_name || selectedModel || 'None'}
              </div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">Deployment Stack</div>
              <div className="mini-metric-value" style={{ fontSize: '0.84rem' }}>
                Vercel &bull; Render &bull; Atlas
              </div>
            </div>
          </div>
        </article>

        <article className="card">
          <h2 className="card-title">Demonstration Risk Thresholds</h2>
          <p className="card-subtitle">
            Configured in FastAPI for demonstration purposes only — not banking or regulatory standards.
          </p>
          <div className="model-metric-pills">
            <div className="mini-metric">
              <div className="mini-metric-label">Low Risk</div>
              <div className="mini-metric-value" style={{ color: '#16a34a' }}>
                &lt; 30%
              </div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">Medium Risk</div>
              <div className="mini-metric-value" style={{ color: '#d97706' }}>
                30% &ndash; 70%
              </div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">High Risk</div>
              <div className="mini-metric-value" style={{ color: '#dc2626' }}>
                &ge; 70%
              </div>
            </div>
          </div>
        </article>
      </section>
    </div>
  );
};

export default SettingsPage;
