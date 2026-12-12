import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import EmptyStateCard from '../common/EmptyStateCard';
import LoadingState from '../common/LoadingState';

const FeatureDistributionChart = ({
  availableFeatures = [],
  selectedFeature,
  onSelectFeature,
  distribution,
  loading = false
}) => {
  const bins = distribution?.bins || [];
  const legitStats = distribution?.statistics?.legitimate;
  const fraudStats = distribution?.statistics?.fraudulent;

  return (
    <section className="card" aria-label="Selected Feature Distribution">
      <div className="card-header">
        <div>
          <h2 className="card-title">Selected Feature Distribution ({selectedFeature})</h2>
          <p className="card-subtitle">
            {distribution?.range_note ||
              'Compare normalized class density (%) across value bins for any feature.'}
          </p>
        </div>

        {availableFeatures.length > 0 ? (
          <div className="model-selector-controls">
            <label htmlFor="feature-dist-select" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              Feature:
            </label>
            <select
              id="feature-dist-select"
              className="select-input"
              style={{ minWidth: '140px' }}
              value={selectedFeature}
              onChange={(e) => onSelectFeature(e.target.value)}
            >
              {availableFeatures.map((feat) => (
                <option key={feat} value={feat}>
                  {feat}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {loading ? (
        <LoadingState message={`Loading ${selectedFeature} distribution...`} />
      ) : bins.length === 0 ? (
        <EmptyStateCard
          title="Feature Distribution Unavailable"
          description="Select a dataset feature once the analytics endpoint responds."
        />
      ) : (
        <>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bins} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="midpoint" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.bin || ''}
                  formatter={(val, name) => [`${Number(val).toFixed(2)}%`, name]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="legitimate_pct" name="Legitimate (%)" fill="#16a34a" radius={[3, 3, 0, 0]} />
                <Bar dataKey="fraud_pct" name="Fraudulent (%)" fill="#dc2626" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {legitStats && fraudStats ? (
            <div className="data-table-wrap" style={{ marginTop: '1rem' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Mean</th>
                    <th>Median</th>
                    <th>Std Dev</th>
                    <th>Min</th>
                    <th>Max</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong style={{ color: '#16a34a' }}>Legitimate (0)</strong>
                    </td>
                    <td>{legitStats.mean}</td>
                    <td>{legitStats.median}</td>
                    <td>{legitStats.std}</td>
                    <td>{legitStats.min}</td>
                    <td>{legitStats.max}</td>
                  </tr>
                  <tr>
                    <td>
                      <strong style={{ color: '#dc2626' }}>Fraudulent (1)</strong>
                    </td>
                    <td>{fraudStats.mean}</td>
                    <td>{fraudStats.median}</td>
                    <td>{fraudStats.std}</td>
                    <td>{fraudStats.min}</td>
                    <td>{fraudStats.max}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};

export default FeatureDistributionChart;
