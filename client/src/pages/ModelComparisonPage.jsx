import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Info } from 'lucide-react';
import ModelSelector from '../components/models/ModelSelector';
import ModelMetricsSummary from '../components/models/ModelMetricsSummary';
import ModelComparisonChart from '../components/charts/ModelComparisonChart';
import ConfusionMatrixChart from '../components/charts/ConfusionMatrixChart';
import ImbalanceExplainerCard from '../components/analytics/ImbalanceExplainerCard';
import ErrorAlert from '../components/common/ErrorAlert';
import LoadingState from '../components/common/LoadingState';
import EmptyStateCard from '../components/common/EmptyStateCard';
import StatusBadge from '../components/common/StatusBadge';
import { useModels } from '../context/ModelContext';

const SORT_OPTIONS = [
  { key: 'pr_auc', label: 'PR-AUC (Test)' },
  { key: 'f1_score', label: 'F1-Score (Test)' },
  { key: 'roc_auc', label: 'ROC-AUC (Test)' },
  { key: 'recall', label: 'Recall (Test)' },
  { key: 'precision', label: 'Precision (Test)' },
  { key: 'accuracy', label: 'Accuracy (Test)' }
];

const METRIC_TOOLTIPS = {
  precision: 'Precision = TP / (TP + FP): Fraction of fraud alerts that were truly fraudulent.',
  recall: 'Recall = TP / (TP + FN): Fraction of actual frauds caught by the model.',
  f1_score: 'F1-Score: Harmonic mean balancing Precision and Recall.',
  roc_auc: 'ROC-AUC: Area under TPR vs FPR curve across all thresholds.',
  pr_auc: 'PR-AUC (Average Precision): Primary area metric for severe class imbalance.',
  accuracy: 'Accuracy = (TP + TN) / Total: Can look high (>99.8%) even if all frauds are missed.'
};

const fmtPct = (val) => (typeof val === 'number' ? `${(val * 100).toFixed(2)}%` : '—');

const ModelComparisonPage = () => {
  const [sortBy, setSortBy] = useState('pr_auc');
  const {
    models,
    loadingModels,
    modelsError,
    selectedModel,
    selectedModelSummary,
    selectedModelDetails,
    loadingMetrics,
    metricsError,
    selectModel,
    refreshModels
  } = useModels();

  const sortedModels = useMemo(() => {
    return [...models].sort((a, b) => {
      const valA = a.metrics?.[sortBy] ?? -1;
      const valB = b.metrics?.[sortBy] ?? -1;
      return valB - valA;
    });
  }, [models, sortBy]);

  const testMetrics =
    selectedModelDetails?.metrics?.test_metrics || selectedModelSummary?.metrics || null;

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-intro-title">Model Evaluation & Leaderboard</h2>
          <p className="page-intro-desc">
            Compare saved held-out test evaluation metrics across Logistic Regression, Random Forest,
            and XGBoost.
          </p>
        </div>

        <div className="model-selector-controls">
          <label htmlFor="leaderboard-sort" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
            Sort Leaderboard By:
          </label>
          <select
            id="leaderboard-sort"
            className="select-input"
            style={{ minWidth: '185px' }}
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value)}
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <ErrorAlert message={modelsError || metricsError} onRetry={refreshModels} />

      <ModelSelector showMetricsPreview={false} />

      {testMetrics ? (
        <section className="kpi-grid" aria-label="Selected Model Key Metrics">
          <article className="kpi-card" title={METRIC_TOOLTIPS.pr_auc}>
            <span className="kpi-label">Selected PR-AUC</span>
            <div className="kpi-value">{fmtPct(testMetrics.pr_auc)}</div>
            <div className="kpi-note">Primary metric for imbalanced fraud detection</div>
          </article>
          <article className="kpi-card" title={METRIC_TOOLTIPS.roc_auc}>
            <span className="kpi-label">Selected ROC-AUC</span>
            <div className="kpi-value">{fmtPct(testMetrics.roc_auc)}</div>
            <div className="kpi-note">Threshold-independent ranking quality</div>
          </article>
          <article className="kpi-card" title={METRIC_TOOLTIPS.f1_score}>
            <span className="kpi-label">Selected F1-Score</span>
            <div className="kpi-value">{fmtPct(testMetrics.f1_score)}</div>
            <div className="kpi-note">Harmonic mean of precision &amp; recall</div>
          </article>
          <article className="kpi-card" title={`${METRIC_TOOLTIPS.precision} ${METRIC_TOOLTIPS.recall}`}>
            <span className="kpi-label">Precision / Recall</span>
            <div className="kpi-value" style={{ fontSize: '1.35rem' }}>
              {fmtPct(testMetrics.precision)} / {fmtPct(testMetrics.recall)}
            </div>
            <div className="kpi-note">False-alarm vs caught-fraud trade-off</div>
          </article>
        </section>
      ) : null}

      <section className="card" style={{ marginBottom: '1.35rem' }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">Model Leaderboard (Held-Out Test Set)</h2>
            <p className="card-subtitle">
              Ranked dynamically by saved <code>{sortBy}</code>. Hover metric headers for
              definitions; click Select to inspect a model.
            </p>
          </div>
        </div>

        {loadingModels ? (
          <LoadingState message="Loading model leaderboard..." />
        ) : sortedModels.length === 0 ? (
          <EmptyStateCard
            icon={Award}
            title="No Models Available for Comparison"
            description="Start the FastAPI and Express services with saved Phase 2 artifacts to populate the leaderboard."
          />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Model</th>
                  <th>Imbalance Strategy</th>
                  <th title={METRIC_TOOLTIPS.precision}>
                    <span className="metric-help-tip">
                      Precision <Info size={12} />
                    </span>
                  </th>
                  <th title={METRIC_TOOLTIPS.recall}>
                    <span className="metric-help-tip">
                      Recall <Info size={12} />
                    </span>
                  </th>
                  <th title={METRIC_TOOLTIPS.f1_score}>
                    <span className="metric-help-tip">
                      F1-Score <Info size={12} />
                    </span>
                  </th>
                  <th title={METRIC_TOOLTIPS.roc_auc}>
                    <span className="metric-help-tip">
                      ROC-AUC <Info size={12} />
                    </span>
                  </th>
                  <th title={METRIC_TOOLTIPS.pr_auc}>
                    <span className="metric-help-tip">
                      PR-AUC <Info size={12} />
                    </span>
                  </th>
                  <th title={METRIC_TOOLTIPS.accuracy}>
                    <span className="metric-help-tip">
                      Accuracy <Info size={12} />
                    </span>
                  </th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sortedModels.map((model, idx) => {
                  const isSelected = model.model_name === selectedModel;
                  const m = model.metrics || {};

                  return (
                    <tr key={model.model_name} className={isSelected ? 'selected-row' : ''}>
                      <td>#{idx + 1}</td>
                      <td>
                        <strong>{model.display_name}</strong>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          <code>{model.model_name}</code>
                        </div>
                      </td>
                      <td>
                        <code>{model.imbalance_strategy || '—'}</code>
                      </td>
                      <td>{fmtPct(m.precision)}</td>
                      <td>{fmtPct(m.recall)}</td>
                      <td>{fmtPct(m.f1_score)}</td>
                      <td>{fmtPct(m.roc_auc)}</td>
                      <td>
                        <strong>{fmtPct(m.pr_auc)}</strong>
                      </td>
                      <td>{fmtPct(m.accuracy)}</td>
                      <td>
                        {isSelected ? (
                          <StatusBadge label="Selected" variant="info" />
                        ) : (
                          <button
                            type="button"
                            className="btn"
                            onClick={() => selectModel(model.model_name)}
                          >
                            <CheckCircle2 size={14} />
                            <span>Select</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid-2">
        <ModelComparisonChart models={sortedModels} />
        <ConfusionMatrixChart
          confusionMatrix={testMetrics?.confusion_matrix || null}
          modelDisplayName={selectedModelSummary?.display_name}
        />
      </section>

      <div style={{ marginBottom: '1.35rem' }}>
        <ImbalanceExplainerCard
          selectedModelDisplayName={selectedModelSummary?.display_name}
          testMetrics={testMetrics}
        />
      </div>

      {loadingMetrics ? (
        <div className="card">
          <LoadingState message="Loading detailed train/test metrics for selected model..." />
        </div>
      ) : (
        <ModelMetricsSummary modelDetails={selectedModelDetails} />
      )}
    </div>
  );
};

export default ModelComparisonPage;
