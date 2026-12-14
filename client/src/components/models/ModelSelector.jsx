import React from 'react';
import { Cpu, RefreshCw } from 'lucide-react';
import { useModels } from '../../context/ModelContext';
import EmptyStateCard from '../common/EmptyStateCard';
import ErrorAlert from '../common/ErrorAlert';
import LoadingState from '../common/LoadingState';
import StatusBadge from '../common/StatusBadge';

const formatMetric = (val) => (typeof val === 'number' ? `${(val * 100).toFixed(2)}%` : '—');

const ModelSelector = ({ showMetricsPreview = true }) => {
  const {
    models,
    loadErrors,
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

  const artifactErrorEntries = Object.entries(loadErrors || {});
  const testMetrics =
    selectedModelDetails?.metrics?.test_metrics || selectedModelSummary?.metrics || null;

  return (
    <section className="model-selector-card" aria-label="ML Model Selector">
      <div className="card-header" style={{ marginBottom: '0.75rem' }}>
        <div>
          <h2 className="card-title">Active ML Model Selection</h2>
          <p className="card-subtitle">
            Dynamically fetched from <code>GET /api/models</code> and preserved across pages.
          </p>
        </div>

        <button
          type="button"
          className="btn"
          onClick={refreshModels}
          disabled={loadingModels}
        >
          <RefreshCw size={14} className={loadingModels ? 'spin' : ''} />
          <span>{loadingModels ? 'Refreshing...' : 'Refresh Models'}</span>
        </button>
      </div>

      {modelsError ? (
        <ErrorAlert message={modelsError} onRetry={refreshModels} />
      ) : null}

      {artifactErrorEntries.length > 0 ? (
        <ErrorAlert
          variant="warn"
          message={`Some model artifacts failed to load: ${artifactErrorEntries
            .map(([name, msg]) => `${name} (${msg})`)
            .join('; ')}`}
        />
      ) : null}

      {loadingModels ? (
        <LoadingState message="Discovering trained models from backend..." />
      ) : models.length === 0 ? (
        <EmptyStateCard
          icon={Cpu}
          title="No Trained Models Available"
          description={
            modelsError
              ? 'Connect the Express backend and FastAPI ML service to discover available models.'
              : 'The backend returned zero loadable model artifacts. Verify Phase 2 artifacts exist.'
          }
        />
      ) : (
        <>
          <div className="model-selector-controls">
            <label htmlFor="fraudshield-model-select" style={{ fontWeight: 600, fontSize: '0.88rem' }}>
              Selected Model:
            </label>
            <select
              id="fraudshield-model-select"
              className="select-input"
              value={selectedModel}
              onChange={(event) => selectModel(event.target.value)}
            >
              {models.map((model) => (
                <option key={model.model_name} value={model.model_name}>
                  {model.display_name} ({model.model_name})
                </option>
              ))}
            </select>

            {selectedModelSummary ? (
              <StatusBadge
                label={selectedModelSummary.available ? 'Artifact Ready' : 'Unavailable'}
                variant={selectedModelSummary.available ? 'ok' : 'error'}
              />
            ) : null}

            {selectedModelSummary?.imbalance_strategy ? (
              <span className="kpi-note">
                Imbalance strategy: <code>{selectedModelSummary.imbalance_strategy}</code>
                {' • '}
                Threshold: <code>{selectedModelSummary.decision_threshold ?? 0.5}</code>
              </span>
            ) : null}
          </div>

          {metricsError ? (
            <div style={{ marginTop: '0.85rem' }}>
              <ErrorAlert message={metricsError} />
            </div>
          ) : null}

          {showMetricsPreview && testMetrics ? (
            <div className="model-metric-pills">
              <div className="mini-metric">
                <div className="mini-metric-label">Test Precision</div>
                <div className="mini-metric-value">
                  {loadingMetrics ? '...' : formatMetric(testMetrics.precision)}
                </div>
              </div>
              <div className="mini-metric">
                <div className="mini-metric-label">Test Recall</div>
                <div className="mini-metric-value">
                  {loadingMetrics ? '...' : formatMetric(testMetrics.recall)}
                </div>
              </div>
              <div className="mini-metric">
                <div className="mini-metric-label">Test F1-Score</div>
                <div className="mini-metric-value">
                  {loadingMetrics ? '...' : formatMetric(testMetrics.f1_score)}
                </div>
              </div>
              <div className="mini-metric">
                <div className="mini-metric-label">ROC-AUC</div>
                <div className="mini-metric-value">
                  {loadingMetrics ? '...' : formatMetric(testMetrics.roc_auc)}
                </div>
              </div>
              <div className="mini-metric">
                <div className="mini-metric-label">PR-AUC</div>
                <div className="mini-metric-value">
                  {loadingMetrics ? '...' : formatMetric(testMetrics.pr_auc)}
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};

export default ModelSelector;
