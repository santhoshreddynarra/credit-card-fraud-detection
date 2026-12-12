import React from 'react';
import { API_BASE_URL } from '../services/api';

const resolveBadgeVariant = (status) => {
  if (status === 'ok' || status === 'connected') return 'ok';
  if (status === 'not_configured') return 'warn';
  if (status === 'unreachable' || status === 'disconnected' || status === 'error') return 'error';
  return 'neutral';
};

const ServiceStatusPanel = ({ health, loading, error }) => {
  const backendStatus = error ? 'unreachable' : health?.status || (loading ? 'checking' : 'unknown');
  const dbStatus = error
    ? 'unknown'
    : health?.database?.status || (loading ? 'checking' : 'unknown');
  const mlStatus = error
    ? 'unknown'
    : health?.mlService?.status || (loading ? 'checking' : 'unknown');
  const modelsLoaded = health?.mlService?.details?.models_loaded;

  return (
    <section className="card" style={{ marginBottom: '1.5rem' }}>
      <h2 className="card-title">Live System Connectivity</h2>
      <p className="card-subtitle">
        Real-time status across React Client &rarr; Express Backend &rarr; MongoDB &rarr; FastAPI ML Service.
      </p>

      <div className="service-list">
        <div className="service-item">
          <div className="service-item-top">
            <span className="service-name">Express API Gateway</span>
            <span className={`status-badge ${resolveBadgeVariant(backendStatus)}`}>
              {backendStatus}
            </span>
          </div>
          <div className="service-meta">Endpoint: {API_BASE_URL}/api/health</div>
        </div>

        <div className="service-item">
          <div className="service-item-top">
            <span className="service-name">MongoDB Database</span>
            <span className={`status-badge ${resolveBadgeVariant(dbStatus)}`}>{dbStatus}</span>
          </div>
          <div className="service-meta">
            {health?.database?.databaseName
              ? `Database: ${health.database.databaseName}`
              : health?.database?.error || 'Configured via server MONGODB_URI'}
          </div>
        </div>

        <div className="service-item">
          <div className="service-item-top">
            <span className="service-name">FastAPI ML Service</span>
            <span className={`status-badge ${resolveBadgeVariant(mlStatus)}`}>{mlStatus}</span>
          </div>
          <div className="service-meta">
            {health?.mlService?.url
              ? `URL: ${health.mlService.url}`
              : 'Waiting for Express health probe'}
          </div>
        </div>

        <div className="service-item">
          <div className="service-item-top">
            <span className="service-name">ML Model Registry</span>
            <span className={`status-badge ${modelsLoaded ? 'ok' : 'neutral'}`}>
              {modelsLoaded ? 'loaded' : 'phase 1'}
            </span>
          </div>
          <div className="service-meta">
            {modelsLoaded
              ? `${health.mlService.details.available_models?.length || 0} model(s) active`
              : 'Models are intentionally unimplemented in Phase 1'}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ServiceStatusPanel;
