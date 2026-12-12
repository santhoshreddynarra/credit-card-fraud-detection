import React from 'react';
import EmptyStateCard from '../common/EmptyStateCard';

const getCorrelationCellStyle = (val) => {
  const num = Number(val);
  const abs = Math.min(Math.abs(num), 1);
  if (num >= 0) {
    const alpha = (0.08 + abs * 0.55).toFixed(2);
    return {
      backgroundColor: `rgba(220, 38, 38, ${alpha})`,
      color: abs > 0.45 ? '#ffffff' : '#0f172a'
    };
  }
  const alpha = (0.08 + abs * 0.55).toFixed(2);
  return {
    backgroundColor: `rgba(37, 99, 235, ${alpha})`,
    color: abs > 0.45 ? '#ffffff' : '#0f172a'
  };
};

const CorrelationHeatmap = ({ correlations }) => {
  const cols = correlations?.heatmap_columns || [];
  const matrix = correlations?.heatmap_matrix || [];

  if (cols.length === 0 || matrix.length === 0) {
    return (
      <section className="card" style={{ marginBottom: '1.35rem' }}>
        <EmptyStateCard
          title="Correlation Heatmap Unavailable"
          description="Pearson feature correlations could not be loaded from the backend."
        />
      </section>
    );
  }

  return (
    <section className="card" style={{ marginBottom: '1.35rem' }} aria-label="Feature Correlation Heatmap">
      <div className="card-header">
        <div>
          <h2 className="card-title">Feature Correlation Heatmap (Pearson Matrix)</h2>
          <p className="card-subtitle">
            Linear correlations across <code>Time</code>, <code>Amount</code>, top{' '}
            <code>Class</code>-correlated PCA components, and target <code>Class</code>.
          </p>
        </div>
      </div>

      <div className="heatmap-scroll">
        <table className="heatmap-table">
          <thead>
            <tr>
              <th>Feature</th>
              {cols.map((col) => (
                <th key={col}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((row) => (
              <tr key={row.feature}>
                <th style={{ textAlign: 'left', paddingLeft: '0.5rem' }}>{row.feature}</th>
                {cols.map((col) => {
                  const value = row[col];
                  return (
                    <td
                      key={`${row.feature}-${col}`}
                      style={getCorrelationCellStyle(value)}
                      title={`${row.feature} vs ${col}: ${value}`}
                    >
                      {Number(value).toFixed(2)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="info-banner" style={{ marginTop: '0.85rem', marginBottom: 0 }}>
        <strong>Interpretation Note:</strong> {correlations?.note}
      </div>
    </section>
  );
};

export default CorrelationHeatmap;
