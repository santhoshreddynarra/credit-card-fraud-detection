import React from 'react';
import { Activity, Percent, ShieldAlert, ShieldCheck } from 'lucide-react';

const formatInt = (num) => (typeof num === 'number' ? num.toLocaleString() : 'Unavailable');

const DatasetStatsGrid = ({ splitSummary, loading = false }) => {
  const trainLegit = splitSummary?.train_class_distribution?.['0'];
  const trainFraud = splitSummary?.train_class_distribution?.['1'];
  const testLegit = splitSummary?.test_class_distribution?.['0'];
  const testFraud = splitSummary?.test_class_distribution?.['1'];

  const hasCounts =
    typeof trainLegit === 'number' &&
    typeof trainFraud === 'number' &&
    typeof testLegit === 'number' &&
    typeof testFraud === 'number';

  const legitimateCount = hasCounts ? trainLegit + testLegit : null;
  const fraudCount = hasCounts ? trainFraud + testFraud : null;
  const totalTransactions = hasCounts ? legitimateCount + fraudCount : null;
  const fraudPercent =
    hasCounts && totalTransactions > 0
      ? `${((fraudCount / totalTransactions) * 100).toFixed(4)}%`
      : 'Unavailable';

  const rawRowsNote =
    typeof splitSummary?.raw_rows === 'number'
      ? `${splitSummary.raw_rows.toLocaleString()} raw rows (${(splitSummary.duplicates_removed || 0).toLocaleString()} duplicates removed)`
      : 'Waiting for model metadata from backend API';

  return (
    <section className="kpi-grid" aria-label="Dataset Transaction Statistics">
      <article className="kpi-card">
        <div className="kpi-card-top">
          <span className="kpi-label">Total Transactions</span>
          <span className="kpi-icon-box blue">
            <Activity size={17} />
          </span>
        </div>
        <div className="kpi-value">
          {loading ? '...' : formatInt(totalTransactions)}
        </div>
        <div className="kpi-note">{rawRowsNote}</div>
      </article>

      <article className="kpi-card">
        <div className="kpi-card-top">
          <span className="kpi-label">Legitimate Transactions</span>
          <span className="kpi-icon-box green">
            <ShieldCheck size={17} />
          </span>
        </div>
        <div className="kpi-value green">
          {loading ? '...' : formatInt(legitimateCount)}
        </div>
        <div className="kpi-note">
          {hasCounts
            ? `Train: ${trainLegit.toLocaleString()} • Test: ${testLegit.toLocaleString()}`
            : 'Requires /api/models/:modelName/metrics'}
        </div>
      </article>

      <article className="kpi-card">
        <div className="kpi-card-top">
          <span className="kpi-label">Fraudulent Transactions</span>
          <span className="kpi-icon-box red">
            <ShieldAlert size={17} />
          </span>
        </div>
        <div className="kpi-value red">
          {loading ? '...' : formatInt(fraudCount)}
        </div>
        <div className="kpi-note">
          {hasCounts
            ? `Train: ${trainFraud.toLocaleString()} • Test: ${testFraud.toLocaleString()}`
            : 'Requires /api/models/:modelName/metrics'}
        </div>
      </article>

      <article className="kpi-card">
        <div className="kpi-card-top">
          <span className="kpi-label">Fraud Percentage</span>
          <span className="kpi-icon-box amber">
            <Percent size={17} />
          </span>
        </div>
        <div className="kpi-value">{loading ? '...' : fraudPercent}</div>
        <div className="kpi-note">Severe minority class imbalance ratio</div>
      </article>
    </section>
  );
};

export default DatasetStatsGrid;
