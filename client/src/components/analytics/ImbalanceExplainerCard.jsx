import React from 'react';
import { HelpCircle } from 'lucide-react';

const ImbalanceExplainerCard = ({ selectedModelDisplayName, testMetrics }) => {
  const cm = testMetrics?.confusion_matrix;
  const support = testMetrics?.support;
  const baselineAccuracy =
    support && support.total > 0
      ? `${((support.legitimate / support.total) * 100).toFixed(2)}%`
      : '99.83%';

  return (
    <section className="card" aria-label="Why Accuracy Is Insufficient">
      <div className="card-header">
        <div>
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <HelpCircle size={18} color="#2563eb" />
            <span>Why Accuracy Is Insufficient for Fraud Detection</span>
          </h2>
          <p className="card-subtitle">
            Because fraudulent transactions make up less than 0.2% of total activity, evaluating a
            model on Accuracy alone is misleading.
          </p>
        </div>
      </div>

      <div className="explainer-grid">
        <div className="explainer-item">
          <h4>The Accuracy Paradox</h4>
          <p>
            On the held-out test set ({support?.total?.toLocaleString() || '56,746'} rows with{' '}
            {support?.fraud?.toLocaleString() || '95'} fraud cases), a naive model predicting{' '}
            <em>Legitimate</em> every time achieves <strong>{baselineAccuracy}</strong> accuracy
            while missing <strong>100% of fraud</strong>.
          </p>
        </div>

        <div className="explainer-item">
          <h4>Why Recall Matters</h4>
          <p>
            <strong>Recall</strong> measures what fraction of actual fraudulent transactions were
            caught. Low recall leaves real fraud undetected and causes direct financial losses.
          </p>
        </div>

        <div className="explainer-item">
          <h4>Why Precision Matters</h4>
          <p>
            <strong>Precision</strong> measures how many fraud alerts were genuinely fraudulent.
            Low precision triggers excessive false alarms that block or inconvenience legitimate
            customers.
          </p>
        </div>

        <div className="explainer-item">
          <h4>Why PR-AUC Is Preferred</h4>
          <p>
            Unlike ROC-AUC, which can remain high due to massive numbers of true negatives,{' '}
            <strong>PR-AUC (Average Precision)</strong> focuses directly on the minority fraud
            class and penalizes false alarms.
          </p>
        </div>
      </div>

      <div className="cm-legend-grid">
        <div className="cm-legend-box tp">
          <strong>True Positives (TP): {cm?.tp?.toLocaleString() ?? '—'}</strong>
          <span>Fraudulent transactions correctly flagged by {selectedModelDisplayName || 'selected model'}.</span>
        </div>
        <div className="cm-legend-box tn">
          <strong>True Negatives (TN): {cm?.tn?.toLocaleString() ?? '—'}</strong>
          <span>Legitimate transactions correctly approved without false alerts.</span>
        </div>
        <div className="cm-legend-box fp">
          <strong>False Positives (FP): {cm?.fp?.toLocaleString() ?? '—'}</strong>
          <span>Legitimate transactions incorrectly flagged as fraud (customer friction).</span>
        </div>
        <div className="cm-legend-box fn">
          <strong>False Negatives (FN): {cm?.fn?.toLocaleString() ?? '—'}</strong>
          <span>Actual fraud transactions missed by the model (undetected loss).</span>
        </div>
      </div>
    </section>
  );
};

export default ImbalanceExplainerCard;
