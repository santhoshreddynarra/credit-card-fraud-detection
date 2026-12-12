import React, { useCallback, useEffect, useState } from 'react';
import { Activity, DollarSign, Percent, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { fetchDatasetAnalytics } from '../services/analyticsService';
import AmountDistributionChart from '../components/analytics/AmountDistributionChart';
import FraudAmountChart from '../components/analytics/FraudAmountChart';
import TimeActivityChart from '../components/analytics/TimeActivityChart';
import CorrelationHeatmap from '../components/analytics/CorrelationHeatmap';
import FeatureDistributionChart from '../components/analytics/FeatureDistributionChart';
import ErrorAlert from '../components/common/ErrorAlert';
import LoadingState from '../components/common/LoadingState';

const DatasetAnalysisPage = () => {
  const [selectedFeature, setSelectedFeature] = useState('V14');
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [featureLoading, setFeatureLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadAnalytics = useCallback(async (featureName, isInitial = false) => {
    if (isInitial) setLoading(true);
    else setFeatureLoading(true);
    setError(null);

    try {
      const res = await fetchDatasetAnalytics(featureName);
      setAnalytics(res.analytics || null);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to load dataset exploration analytics from backend.'
      );
    } finally {
      setLoading(false);
      setFeatureLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics(selectedFeature, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFeatureChange = (nextFeature) => {
    setSelectedFeature(nextFeature);
    loadAnalytics(nextFeature, false);
  };

  const overview = analytics?.overview;
  const amountStats = analytics?.amount_statistics;
  const classChartData = (analytics?.class_distribution || []).map((item) => ({
    ...item,
    color: item.class_value === 1 ? '#dc2626' : '#16a34a'
  }));

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-intro-title">Kaggle Dataset Exploration</h2>
          <p className="page-intro-desc">
            Aggregated distributions, transaction amount profiles, temporal activity, and feature
            correlations computed directly from <code>creditcard.csv</code>.
          </p>
        </div>
      </div>

      <ErrorAlert message={error} onRetry={() => loadAnalytics(selectedFeature, true)} />

      {loading && !analytics ? (
        <div className="card">
          <LoadingState message="Loading dataset exploration statistics..." />
        </div>
      ) : (
        <>
          <section className="kpi-grid" aria-label="Source Dataset Overview">
            <article className="kpi-card">
              <div className="kpi-card-top">
                <span className="kpi-label">Total Transactions</span>
                <span className="kpi-icon-box blue">
                  <Activity size={17} />
                </span>
              </div>
              <div className="kpi-value">
                {overview?.total_transactions?.toLocaleString() ?? 'Unavailable'}
              </div>
              <div className="kpi-note">
                {overview
                  ? `${overview.deduplicated_total.toLocaleString()} unique (${overview.duplicate_rows.toLocaleString()} duplicates)`
                  : 'Raw CSV record count'}
              </div>
            </article>

            <article className="kpi-card">
              <div className="kpi-card-top">
                <span className="kpi-label">Legitimate Transactions</span>
                <span className="kpi-icon-box green">
                  <ShieldCheck size={17} />
                </span>
              </div>
              <div className="kpi-value green">
                {overview?.legitimate_transactions?.toLocaleString() ?? 'Unavailable'}
              </div>
              <div className="kpi-note">
                Mean amount: ${amountStats?.legitimate?.mean?.toFixed(2) ?? '—'}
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
                {overview?.fraudulent_transactions?.toLocaleString() ?? 'Unavailable'}
              </div>
              <div className="kpi-note">
                Mean amount: ${amountStats?.fraudulent?.mean?.toFixed(2) ?? '—'}
              </div>
            </article>

            <article className="kpi-card">
              <div className="kpi-card-top">
                <span className="kpi-label">Fraud Percentage</span>
                <span className="kpi-icon-box amber">
                  <Percent size={17} />
                </span>
              </div>
              <div className="kpi-value">
                {overview ? `${overview.fraud_percentage}%` : 'Unavailable'}
              </div>
              <div className="kpi-note">
                Imbalance ratio: {overview?.imbalance_ratio ?? '—'} : 1
              </div>
            </article>
          </section>

          {amountStats ? (
            <section className="card" style={{ marginBottom: '1.35rem' }}>
              <div className="card-header">
                <div>
                  <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <DollarSign size={17} color="#2563eb" />
                    <span>Transaction Amount Summary Statistics</span>
                  </h2>
                  <p className="card-subtitle">
                    {analytics?.pca_note}
                  </p>
                </div>
              </div>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Segment</th>
                      <th>Min</th>
                      <th>Q1 (25%)</th>
                      <th>Median</th>
                      <th>Mean</th>
                      <th>Q3 (75%)</th>
                      <th>Max</th>
                      <th>Std Dev</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { label: 'All Transactions', stats: amountStats.overall },
                      { label: 'Legitimate (Class 0)', stats: amountStats.legitimate },
                      { label: 'Fraudulent (Class 1)', stats: amountStats.fraudulent }
                    ].map(({ label, stats }) => (
                      <tr key={label}>
                        <td>
                          <strong>{label}</strong>
                        </td>
                        <td>${stats.min.toFixed(2)}</td>
                        <td>${stats.q25.toFixed(2)}</td>
                        <td>${stats.median.toFixed(2)}</td>
                        <td>${stats.mean.toFixed(2)}</td>
                        <td>${stats.q75.toFixed(2)}</td>
                        <td>${stats.max.toFixed(2)}</td>
                        <td>${stats.std.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className="grid-2">
            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Fraud vs Legitimate Distribution</h2>
                  <p className="card-subtitle">
                    Severe class imbalance ({overview?.fraud_percentage ?? '—'}% fraudulent)
                  </p>
                </div>
              </div>
              <div className="chart-container">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={classChartData}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={96}
                      paddingAngle={2}
                    >
                      {classChartData.map((entry) => (
                        <Cell key={entry.label} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val, name, item) => [
                        `${Number(val).toLocaleString()} (${item?.payload?.percentage}%)`,
                        name
                      ]}
                    />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <AmountDistributionChart
              amountDistribution={analytics?.amount_distribution || []}
              amountStats={amountStats}
            />
          </section>

          <section className="grid-2">
            <FraudAmountChart
              amountDistribution={analytics?.amount_distribution || []}
              amountStats={amountStats}
            />
            <TimeActivityChart timeDistribution={analytics?.time_distribution || []} />
          </section>

          <CorrelationHeatmap correlations={analytics?.correlations} />

          <FeatureDistributionChart
            availableFeatures={analytics?.available_features || []}
            selectedFeature={selectedFeature}
            onSelectFeature={handleFeatureChange}
            distribution={analytics?.selected_feature_distribution}
            loading={featureLoading}
          />
        </>
      )}
    </div>
  );
};

export default DatasetAnalysisPage;
