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

const FraudAmountChart = ({ amountDistribution = [], amountStats = null }) => {
  if (!amountDistribution || amountDistribution.length === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Fraudulent Transaction Amount Distribution</h2>
            <p className="card-subtitle">Relative share (%) by amount range</p>
          </div>
        </div>
        <EmptyStateCard
          title="Fraud Amount Distribution Unavailable"
          description="Dataset fraud amount distribution could not be loaded from the backend."
        />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Fraud vs Legitimate Amount Profile (%)</h2>
          <p className="card-subtitle">
            Share of each class per amount bucket (Fraud median: $
            {amountStats?.fraudulent?.median?.toFixed(2) ?? '—'} vs Legit: $
            {amountStats?.legitimate?.median?.toFixed(2) ?? '—'})
          </p>
        </div>
      </div>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={amountDistribution} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="bucket" interval={0} tick={{ fontSize: 10, fill: '#475569' }} />
            <YAxis unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
            <Tooltip
              formatter={(value, name, item) => {
                const count =
                  name.includes('Fraud')
                    ? item?.payload?.fraud_count
                    : item?.payload?.legitimate_count;
                return [`${Number(value).toFixed(2)}% (${count?.toLocaleString() ?? 0} tx)`, name];
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar dataKey="legitimate_pct" name="Legitimate Share (%)" fill="#16a34a" radius={[4, 4, 0, 0]} />
            <Bar dataKey="fraud_pct" name="Fraudulent Share (%)" fill="#dc2626" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default FraudAmountChart;
