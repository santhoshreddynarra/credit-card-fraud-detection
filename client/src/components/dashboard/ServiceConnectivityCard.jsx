import React from 'react';
import { RefreshCw } from 'lucide-react';
import { API_BASE_URL } from '../../services/api';
import StatusBadge from '../common/StatusBadge';

const badgeVariant = (status) => {
  if (status === 'ok' || status === 'connected') return 'ok';
  if (status === 'not_configured' || status === 'degraded') return 'warn';
  if (
    status === 'unreachable' ||
    status === 'disconnected' ||
    status === 'incompatible' ||
    status === 'error'
  ) {
    return 'error';
  }
  return 'neutral';
};

const ServiceConnectivityCard = ({ health, loading, error, onRefresh }) => {
  const expressStatus = error ? 'unreachable' : health?.status || (loading ? 'checking' : 'unknown');
  const dbStatus = error ? 'unknown' : health?.database?.status || (loading ? 'checking' : 'unknown');
  const mlStatus = error ? 'unknown' : health?.mlService?.status || (loading ? 'checking' : 'unknown');
  const loadedCount =
    health?.readiness?.availableModelsCount ??
    (Array.isArray(health?.mlService?.details?.available_models)
      ? health.mlService.details.available_models.length
      : 0);
  const modelsReady = Boolean(
    mlStatus === 'connected' &&
      (health?.readiness?.modelsLoaded ?? health?.mlService?.details?.models_loaded) &&
      loadedCount > 0
  );

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Service Connectivity &amp; Readiness</h2>
          <p className="card-subtitle">
            Distinguishes process reachability from loaded ML model readiness and database status.
          </p>
        </div>
        {onRefresh ? (
          <button type="button" className="btn" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>{loading ? 'Checking...' : 'Refresh'}</span>
          </button>
        ) : null}
      </div>

      <div className="service-grid">
        <div className="service-tile">
          <div className="service-tile-top">
            <span className="service-tile-name">Express Backend</span>
            <StatusBadge label={expressStatus} variant={badgeVariant(expressStatus)} />
          </div>
          <div className="service-tile-meta">{API_BASE_URL}/api/health</div>
        </div>

        <div className="service-tile">
          <div className="service-tile-top">
            <span className="service-tile-name">MongoDB</span>
            <StatusBadge label={dbStatus} variant={badgeVariant(dbStatus)} />
          </div>
          <div className="service-tile-meta">
            {health?.database?.databaseName
              ? `Database: ${health.database.databaseName}`
              : health?.database?.error || 'Configured via server MONGODB_URI'}
          </div>
        </div>

        <div className="service-tile">
          <div className="service-tile-top">
            <span className="service-tile-name">FastAPI ML Service</span>
            <StatusBadge label={mlStatus} variant={badgeVariant(mlStatus)} />
          </div>
          <div className="service-tile-meta">
            {health?.mlService?.error
              ? `${health.mlService.url || 'ML Service'} — ${health.mlService.error}`
              : health?.mlService?.url || 'Proxied exclusively via Express'}
          </div>
        </div>

        <div className="service-tile">
          <div className="service-tile-top">
            <span className="service-tile-name">Loaded ML Models</span>
            <StatusBadge
              label={modelsReady ? `${loadedCount} Ready` : 'Not Ready'}
              variant={modelsReady ? 'ok' : mlStatus === 'unknown' ? 'neutral' : 'error'}
            />
          </div>
          <div className="service-tile-meta">
            {modelsReady
              ? health.mlService.details.available_models.join(', ')
              : mlStatus === 'incompatible'
                ? 'Incompatible upstream service at ML_SERVICE_URL (no FastAPI model registry)'
                : mlStatus === 'degraded'
                  ? 'FastAPI reachable, but zero model artifacts are loaded'
                  : 'Waiting for FastAPI model registry'}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ServiceConnectivityCard;
