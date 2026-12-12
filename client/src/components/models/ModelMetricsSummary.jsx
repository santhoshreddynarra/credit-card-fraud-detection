import React from 'react';
import StatusBadge from '../common/StatusBadge';

const fmtPct = (val) => (typeof val === 'number' ? `${(val * 100).toFixed(2)}%` : '—');

const ModelMetricsSummary = ({ modelDetails }) => {
  if (!modelDetails) {
    return null;
  }

  const { display_name: displayName, model_name: modelName, metadata, metrics } = modelDetails;
  const testMetrics = metrics?.test_metrics;
  const trainMetrics = metrics?.train_metrics;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">{displayName} — Saved Evaluation Details</h2>
          <p className="card-subtitle">
            Algorithm: <code>{metadata?.algorithm || modelName}</code> &bull; Threshold:{' '}
            <code>{metadata?.decision_threshold ?? metrics?.threshold ?? 0.5}</code>
          </p>
        </div>
        <StatusBadge label={modelName} variant="info" />
      </div>

      <div className="grid-2" style={{ marginBottom: 0 }}>
        <div>
          <h3 style={{ margin: '0 0 0.65rem', fontSize: '0.9rem' }}>Test Split Performance</h3>
          <div className="model-metric-pills" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
            <div className="mini-metric">
              <div className="mini-metric-label">Precision</div>
              <div className="mini-metric-value">{fmtPct(testMetrics?.precision)}</div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">Recall</div>
              <div className="mini-metric-value">{fmtPct(testMetrics?.recall)}</div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">F1-Score</div>
              <div className="mini-metric-value">{fmtPct(testMetrics?.f1_score)}</div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">PR-AUC</div>
              <div className="mini-metric-value">{fmtPct(testMetrics?.pr_auc)}</div>
            </div>
          </div>
        </div>

        <div>
          <h3 style={{ margin: '0 0 0.65rem', fontSize: '0.9rem' }}>Train Split Performance</h3>
          <div className="model-metric-pills" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
            <div className="mini-metric">
              <div className="mini-metric-label">Precision</div>
              <div className="mini-metric-value">{fmtPct(trainMetrics?.precision)}</div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">Recall</div>
              <div className="mini-metric-value">{fmtPct(trainMetrics?.recall)}</div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">F1-Score</div>
              <div className="mini-metric-value">{fmtPct(trainMetrics?.f1_score)}</div>
            </div>
            <div className="mini-metric">
              <div className="mini-metric-label">PR-AUC</div>
              <div className="mini-metric-value">{fmtPct(trainMetrics?.pr_auc)}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ModelMetricsSummary;
