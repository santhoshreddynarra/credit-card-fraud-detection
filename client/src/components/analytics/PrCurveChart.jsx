import React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import EmptyStateCard from '../common/EmptyStateCard';

const MODEL_COLORS = {
  logistic_regression: '#d97706',
  random_forest: '#16a34a',
  xgboost: '#2563eb'
};

const PrCurveChart = ({ modelsAnalytics = [], baselineFraudRate = null }) => {
  const modelsWithCurves = modelsAnalytics.filter(
    (m) => m.curves_available && Array.isArray(m.pr_curve) && m.pr_curve.length > 0
  );

  if (modelsWithCurves.length === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Precision-Recall Curves (Test Set)</h2>
            <p className="card-subtitle">Precision vs Recall across thresholds</p>
          </div>
        </div>
        <EmptyStateCard
          title="Precision-Recall Curves Unavailable"
          description="Test split PR coordinates require dataset access in the ML service."
        />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Precision-Recall Curves (Held-Out Test Set)</h2>
          <p className="card-subtitle">
            Highlights fraud-class trade-off under extreme imbalance (higher curve = better)
          </p>
        </div>
      </div>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 10, right: 16, left: -10, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              type="number"
              dataKey="recall"
              domain={[0, 1]}
              allowDuplicatedCategory={false}
              tick={{ fontSize: 11, fill: '#475569' }}
              label={{ value: 'Recall', position: 'insideBottom', offset: -4, fontSize: 11 }}
            />
            <YAxis
              type="number"
              domain={[0, 1]}
              tick={{ fontSize: 11, fill: '#475569' }}
              label={{ value: 'Precision', angle: -90, position: 'insideLeft', offset: 14, fontSize: 11 }}
            />
            <Tooltip
              formatter={(value, name) => [`${(Number(value) * 100).toFixed(2)}%`, name]}
              labelFormatter={(recall) => `Recall: ${(Number(recall) * 100).toFixed(2)}%`}
            />
            <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
            {typeof baselineFraudRate === 'number' ? (
              <ReferenceLine
                y={baselineFraudRate}
                stroke="#dc2626"
                strokeDasharray="4 4"
                label={{
                  value: `Baseline (${(baselineFraudRate * 100).toFixed(2)}%)`,
                  position: 'insideTopRight',
                  fontSize: 10,
                  fill: '#dc2626'
                }}
              />
            ) : null}
            {modelsWithCurves.map((model) => (
              <Line
                key={model.model_name}
                data={model.pr_curve}
                type="monotone"
                dataKey="precision"
                name={`${model.display_name} (${((model.test_metrics?.pr_auc || 0) * 100).toFixed(2)}%)`}
                stroke={MODEL_COLORS[model.model_name] || '#2563eb'}
                strokeWidth={2.2}
                dot={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default PrCurveChart;
