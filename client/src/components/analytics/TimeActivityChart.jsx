import React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import EmptyStateCard from '../common/EmptyStateCard';

const TimeActivityChart = ({ timeDistribution = [] }) => {
  if (!timeDistribution || timeDistribution.length === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Transaction Activity Over Time</h2>
            <p className="card-subtitle">Hourly transaction volume over 48 hours</p>
          </div>
        </div>
        <EmptyStateCard
          title="Time Activity Unavailable"
          description="Hourly dataset time series could not be loaded from the backend."
        />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Transaction Activity Over Time (48-Hour Window)</h2>
          <p className="card-subtitle">
            Legitimate volume (left axis) vs Fraudulent incidents per hour (right axis)
          </p>
        </div>
      </div>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={timeDistribution} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} interval={5} />
            <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#2563eb' }} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#dc2626' }} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="legitimate_count"
              name="Legitimate Transactions"
              stroke="#2563eb"
              strokeWidth={2}
              dot={false}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="fraud_count"
              name="Fraudulent Transactions"
              stroke="#dc2626"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default TimeActivityChart;
