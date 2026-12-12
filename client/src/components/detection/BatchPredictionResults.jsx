import React, { useMemo, useState } from 'react';
import { Download, Filter } from 'lucide-react';
import { buildBatchExportCsv, sanitizeExportFileName } from '../../utils/csvHelper';
import StatusBadge from '../common/StatusBadge';
import EmptyStateCard from '../common/EmptyStateCard';

const FILTER_OPTIONS = [
  { key: 'all', label: 'All Transactions' },
  { key: 'fraud', label: 'Fraudulent' },
  { key: 'legit', label: 'Legitimate' },
  { key: 'high_risk', label: 'High Risk' }
];

const riskBadgeVariant = (riskLevel) => {
  if (riskLevel === 'HIGH') return 'error';
  if (riskLevel === 'MEDIUM') return 'warn';
  return 'ok';
};

const BatchPredictionResults = ({ batchResult, uploadedTransactions }) => {
  const [filter, setFilter] = useState('all');

  const predictions = batchResult?.predictions || [];

  const filteredPredictions = useMemo(() => {
    if (filter === 'fraud') {
      return predictions.filter((p) => p.prediction === 1 || p.is_fraud);
    }
    if (filter === 'legit') {
      return predictions.filter((p) => p.prediction === 0 && !p.is_fraud);
    }
    if (filter === 'high_risk') {
      return predictions.filter((p) => p.risk_level === 'HIGH');
    }
    return predictions;
  }, [predictions, filter]);

  if (!batchResult) return null;

  const fraudPct = `${((batchResult.fraud_rate || 0) * 100).toFixed(2)}%`;

  const handleDownloadCsv = () => {
    const csvContent = buildBatchExportCsv(
      uploadedTransactions || [],
      predictions,
      batchResult.model_name
    );
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const baseName = sanitizeExportFileName((batchResult.fileName || 'batch').replace(/\.csv$/i, ''));
    const safeModel = sanitizeExportFileName(batchResult.model_name);
    link.download = `${baseName}_${safeModel}_predictions.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card" style={{ marginTop: '1.35rem' }} aria-label="Batch Prediction Results">
      <div className="card-header">
        <div>
          <h2 className="card-title">Batch Prediction Summary</h2>
          <p className="card-subtitle">
            File: <strong>{batchResult.fileName || 'batch_upload.csv'}</strong> &bull; Selected
            model: <strong>{batchResult.display_name || batchResult.model_name}</strong>
          </p>
        </div>

        <div className="btn-group">
          <StatusBadge
            label={batchResult.persisted ? 'Summary Saved to History' : 'History DB Offline'}
            variant={batchResult.persisted ? 'info' : 'neutral'}
          />
          <button type="button" className="btn btn-primary" onClick={handleDownloadCsv}>
            <Download size={14} />
            <span>Download Results CSV</span>
          </button>
        </div>
      </div>

      <div className="kpi-grid" style={{ marginBottom: '1rem' }}>
        <article className="kpi-card">
          <span className="kpi-label">Total Processed</span>
          <div className="kpi-value">
            {(batchResult.total_processed ?? 0).toLocaleString()}
          </div>
          <div className="kpi-note">Threshold: {batchResult.threshold ?? 0.5}</div>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Predicted Legitimate</span>
          <div className="kpi-value green">
            {(batchResult.legitimate_count ?? 0).toLocaleString()}
          </div>
          <div className="kpi-note">Class 0 transactions</div>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Predicted Fraudulent</span>
          <div className="kpi-value red">
            {(batchResult.fraud_count ?? 0).toLocaleString()}
          </div>
          <div className="kpi-note">Class 1 transactions flagged</div>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Fraud Percentage</span>
          <div className="kpi-value">{fraudPct}</div>
          <div className="kpi-note">
            Model: <code>{batchResult.model_name}</code>
          </div>
        </article>
      </div>

      <div className="info-banner" style={{ marginBottom: '1rem' }}>
        {batchResult.risk_thresholds_note ||
          'Demonstration risk thresholds (LOW < 0.3, MEDIUM 0.3–0.7, HIGH >= 0.7) are configurable and do not represent banking standards.'}
      </div>

      <div className="toolbar-row" style={{ marginBottom: '0.85rem' }}>
        <div className="filter-pills" role="group" aria-label="Filter batch results">
          <Filter size={15} color="#475569" />
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className={`filter-pill${filter === opt.key ? ' active' : ''}`}
              onClick={() => setFilter(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <span className="kpi-note">
          Showing {filteredPredictions.length.toLocaleString()} of{' '}
          {predictions.length.toLocaleString()} transactions
        </span>
      </div>

      {filteredPredictions.length === 0 ? (
        <EmptyStateCard
          title="No Matching Transactions"
          description="No rows match the selected filter criteria."
        />
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Transaction Index</th>
                <th>Time</th>
                <th>Amount</th>
                <th>Predicted Class</th>
                <th>Fraud Probability</th>
                <th>Risk Level</th>
              </tr>
            </thead>
            <tbody>
              {filteredPredictions.map((row) => {
                const isFraud = row.prediction === 1 || row.is_fraud;
                const sourceRow = uploadedTransactions?.[row.row_index] || {};
                const probPct = `${((row.fraud_probability || 0) * 100).toFixed(2)}%`;

                return (
                  <tr key={row.row_index}>
                    <td>#{(row.row_index ?? 0) + 1}</td>
                    <td>{sourceRow.Time ?? '—'}</td>
                    <td>{sourceRow.Amount ?? '—'}</td>
                    <td>
                      <StatusBadge
                        label={isFraud ? 'Fraudulent (1)' : 'Legitimate (0)'}
                        variant={isFraud ? 'error' : 'ok'}
                      />
                    </td>
                    <td>{probPct}</td>
                    <td>
                      <StatusBadge
                        label={row.risk_level}
                        variant={riskBadgeVariant(row.risk_level)}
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
  );
};

export default BatchPredictionResults;
