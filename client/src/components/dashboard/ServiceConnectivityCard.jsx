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
  const loadedCount = health?.mlService?.details?.available_models?.length ?? 0;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Service Connectivity</h2>
          <p className="card-subtitle">
            Live status across Express API Gateway, MongoDB, and FastAPI ML Service.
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
              label={loadedCount > 0 ? `${loadedCount} Active` : 'None'}
              variant={loadedCount > 0 ? 'info' : 'neutral'}
            />
          </div>
          <div className="service-tile-meta">
            {loadedCount > 0
              ? health.mlService.details.available_models.join(', ')
              : 'Waiting for FastAPI model registry'}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ServiceConnectivityCard;
