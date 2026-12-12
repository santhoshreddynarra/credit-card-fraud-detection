import React from 'react';
import StatusBadge from '../common/StatusBadge';
import EmptyStateCard from '../common/EmptyStateCard';

const fmtPct = (val) => (typeof val === 'number' ? `${(val * 100).toFixed(2)}%` : '—');

const ConfusionMatrixCard = ({ model, isSelected, onSelect }) => {
  const cm = model.confusion_matrix || {};
  const rates = model.rates || {};

  return (
    <article
      className="card"
      style={{
        borderColor: isSelected ? '#2563eb' : undefined,
        boxShadow: isSelected ? '0 0 0 2px rgba(37, 99, 235, 0.12)' : undefined
      }}
    >
      <div className="card-header">
        <div>
          <h3 className="card-title">{model.display_name}</h3>
          <p className="card-subtitle">
            TPR: {fmtPct(rates.true_positive_rate)} &bull; FPR: {fmtPct(rates.false_positive_rate)}
          </p>
        </div>
        {isSelected ? (
          <StatusBadge label="Selected" variant="info" />
        ) : (
          <button type="button" className="btn" onClick={() => onSelect(model.model_name)}>
            Inspect
          </button>
        )}
      </div>

      <div className="cm-matrix-grid" role="table" aria-label={`${model.display_name} confusion matrix`}>
        <div className="cm-header-cell">Actual \ Pred</div>
        <div className="cm-header-cell">Pred Legit (0)</div>
        <div className="cm-header-cell">Pred Fraud (1)</div>

        <div className="cm-header-cell">Actual Legit (0)</div>
        <div
          className="cm-cell"
          style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', color: '#14532d' }}
        >
          <div className="cm-cell-count">{(cm.tn ?? 0).toLocaleString()}</div>
          <div className="cm-cell-sub">True Negative (TN)</div>
        </div>
        <div
          className="cm-cell"
          style={{ backgroundColor: '#fffbeb', borderColor: '#fde68a', color: '#78350f' }}
        >
          <div className="cm-cell-count">{(cm.fp ?? 0).toLocaleString()}</div>
          <div className="cm-cell-sub">False Positive (FP)</div>
        </div>

        <div className="cm-header-cell">Actual Fraud (1)</div>
        <div
          className="cm-cell"
          style={{ backgroundColor: '#fef2f2', borderColor: '#fecaca', color: '#7f1d1d' }}
        >
          <div className="cm-cell-count">{(cm.fn ?? 0).toLocaleString()}</div>
          <div className="cm-cell-sub">False Negative (FN)</div>
        </div>
        <div
          className="cm-cell"
          style={{ backgroundColor: '#eff6ff', borderColor: '#bfdbfe', color: '#1e3a8a' }}
        >
          <div className="cm-cell-count">{(cm.tp ?? 0).toLocaleString()}</div>
          <div className="cm-cell-sub">True Positive (TP)</div>
        </div>
      </div>
    </article>
  );
};

const ConfusionMatrixGrid = ({ modelsAnalytics = [], selectedModel, onSelectModel }) => {
  if (!modelsAnalytics || modelsAnalytics.length === 0) {
    return (
      <section className="card">
        <EmptyStateCard
          title="Confusion Matrices Unavailable"
          description="Model evaluation analytics could not be loaded from the Express backend."
        />
      </section>
    );
  }

  return (
    <section style={{ marginBottom: '1.35rem' }} aria-label="Confusion Matrices for All Models">
      <div className="card-header" style={{ marginBottom: '0.85rem' }}>
        <div>
          <h2 className="card-title">Held-Out Test Confusion Matrices (All Models)</h2>
          <p className="card-subtitle">
            Exact true/false classification counts across the 56,746-row deduplicated test split.
          </p>
        </div>
      </div>

      <div className="grid-3">
        {modelsAnalytics.map((model) => (
          <ConfusionMatrixCard
            key={model.model_name}
            model={model}
            isSelected={model.model_name === selectedModel}
            onSelect={onSelectModel}
          />
        ))}
      </div>
    </section>
  );
};

export default ConfusionMatrixGrid;
