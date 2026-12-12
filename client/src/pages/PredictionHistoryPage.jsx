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

const SOURCE_FILTERS = [
  { key: '', label: 'All Sources' },
  { key: 'single', label: 'Single' },
  { key: 'batch', label: 'Batch' }
];

const PredictionHistoryPage = () => {
  const [sourceFilter, setSourceFilter] = useState('');
  const [records, setRecords] = useState([]);
  const [statusMessage, setStatusMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchPredictionHistory(50, sourceFilter);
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
  }, [sourceFilter]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-intro-title">Prediction Audit Log</h2>
          <p className="page-intro-desc">
            Prediction metadata and batch summaries retrieved from <code>GET /api/predictions</code>.
          </p>
        </div>

        <div className="btn-group">
          <div className="filter-pills" role="group" aria-label="Filter prediction history by source">
            {SOURCE_FILTERS.map((opt) => (
              <button
                key={opt.key || 'all'}
                type="button"
                className={`filter-pill${sourceFilter === opt.key ? ' active' : ''}`}
                onClick={() => setSourceFilter(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button type="button" className="btn" onClick={loadHistory} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>{loading ? 'Loading...' : 'Refresh'}</span>
          </button>
        </div>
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
              'No scored transactions or batch summaries are stored yet. Run a prediction on the Fraud Detection page to record history.'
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
                  <th>Batch / Details</th>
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

                  const batchLabel =
                    item.sourceType === 'batch'
                      ? `${item.batchId?.fileName || 'Batch'} (${
                          item.batchSummary?.totalProcessed ?? item.batchId?.rowCount ?? 0
                        } rows)`
                      : item.transactionSummary?.Amount !== undefined
                        ? `Amount: ${item.transactionSummary.Amount}`
                        : 'Single Tx';

                  return (
                    <tr key={item._id}>
                      <td>{formatDateTime(item.predictedAt || item.createdAt)}</td>
                      <td>
                        <code>{item.modelName}</code>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>
                        {item.sourceType || 'single'}
                      </td>
                      <td>{batchLabel}</td>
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
