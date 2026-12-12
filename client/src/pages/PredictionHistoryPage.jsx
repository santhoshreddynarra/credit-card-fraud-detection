import React, { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { fetchPredictionHistory } from '../services/predictionService';
import LoadingState from '../components/common/LoadingState';
import ErrorAlert from '../components/common/ErrorAlert';
import EmptyStateCard from '../components/common/EmptyStateCard';
import StatusBadge from '../components/common/StatusBadge';

const riskVariant = (riskLevel) => {
  if (riskLevel === 'HIGH') return 'error';
  if (riskLevel === 'MEDIUM') return 'warn';
  if (riskLevel === 'LOW') return 'ok';
  return 'neutral';
};

const formatDateTime = (iso) => {
  if (!iso) return '—';
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString();
};

const PredictionHistoryPage = () => {
  const [records, setRecords] = useState([]);
  const [statusMessage, setStatusMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchPredictionHistory(25);
      setRecords(Array.isArray(result.data) ? result.data : []);
      setStatusMessage(result.message || '');
    } catch (err) {
      setRecords([]);
      setError(
        err.response?.data?.message ||
          err.message ||
          'Unable to fetch prediction history from Express backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-intro-title">Prediction Audit Log</h2>
          <p className="page-intro-desc">
            Prediction records and batch summaries retrieved from <code>GET /api/predictions</code>.
          </p>
        </div>

        <button type="button" className="btn" onClick={loadHistory} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          <span>{loading ? 'Loading...' : 'Refresh History'}</span>
        </button>
      </div>

      <ErrorAlert message={error} onRetry={loadHistory} />

      {!error && statusMessage ? (
        <ErrorAlert variant="warn" message={statusMessage} />
      ) : null}

      <section className="card">
        {loading ? (
          <LoadingState message="Loading prediction history..." />
        ) : records.length === 0 ? (
          <EmptyStateCard
            icon={History}
            title="No Prediction History Found"
            description={
              statusMessage ||
              'No scored transactions or batch summaries are stored yet. History entries will appear here after running predictions in Phase 5.'
            }
          />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Selected Model</th>
                  <th>Source</th>
                  <th>Predicted Result</th>
                  <th>Fraud Probability</th>
                  <th>Risk Level</th>
                </tr>
              </thead>
              <tbody>
                {records.map((item) => {
                  const isFraud = Boolean(item.isFraud ?? item.prediction === 1);
                  const probabilityPct =
                    typeof item.fraudProbability === 'number'
                      ? `${(item.fraudProbability * 100).toFixed(2)}%`
                      : '—';

                  return (
                    <tr key={item._id}>
                      <td>{formatDateTime(item.predictedAt || item.createdAt)}</td>
                      <td>
                        <code>{item.modelName}</code>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>
                        {item.sourceType || 'single'}
                        {item.batchSummary?.totalProcessed
                          ? ` (${item.batchSummary.totalProcessed} rows)`
                          : ''}
                      </td>
                      <td>
                        <StatusBadge
                          label={isFraud ? 'Fraudulent (1)' : 'Legitimate (0)'}
                          variant={isFraud ? 'error' : 'ok'}
                        />
                      </td>
                      <td>{probabilityPct}</td>
                      <td>
                        <StatusBadge
                          label={item.riskLevel || 'UNKNOWN'}
                          variant={riskVariant(item.riskLevel)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default PredictionHistoryPage;
