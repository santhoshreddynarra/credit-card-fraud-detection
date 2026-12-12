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

const RocCurveChart = ({ modelsAnalytics = [] }) => {
  const modelsWithCurves = modelsAnalytics.filter(
    (m) => m.curves_available && Array.isArray(m.roc_curve) && m.roc_curve.length > 0
  );

  if (modelsWithCurves.length === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">ROC Curves (Test Set)</h2>
            <p className="card-subtitle">True Positive Rate vs False Positive Rate</p>
          </div>
        </div>
        <EmptyStateCard
          title="ROC Curves Unavailable"
          description="Test split ROC coordinates require dataset access in the ML service."
        />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">ROC Curves (Held-Out Test Set)</h2>
          <p className="card-subtitle">
            True Positive Rate vs False Positive Rate across classification thresholds
          </p>
        </div>
      </div>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 10, right: 16, left: -10, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              type="number"
              dataKey="fpr"
              domain={[0, 1]}
              allowDuplicatedCategory={false}
              tick={{ fontSize: 11, fill: '#475569' }}
              label={{ value: 'False Positive Rate', position: 'insideBottom', offset: -4, fontSize: 11 }}
            />
            <YAxis
              type="number"
              domain={[0, 1]}
              tick={{ fontSize: 11, fill: '#475569' }}
              label={{ value: 'True Positive Rate', angle: -90, position: 'insideLeft', offset: 14, fontSize: 11 }}
            />
            <Tooltip
              formatter={(value, name) => [`${(Number(value) * 100).toFixed(2)}%`, name]}
              labelFormatter={(fpr) => `FPR: ${(Number(fpr) * 100).toFixed(2)}%`}
            />
            <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
            <ReferenceLine
              segment={[
                { x: 0, y: 0 },
                { x: 1, y: 1 }
              ]}
              stroke="#94a3b8"
              strokeDasharray="4 4"
            />
            {modelsWithCurves.map((model) => (
              <Line
                key={model.model_name}
                data={model.roc_curve}
                type="monotone"
                dataKey="tpr"
                name={`${model.display_name} (${((model.test_metrics?.roc_auc || 0) * 100).toFixed(2)}%)`}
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

export default RocCurveChart;
