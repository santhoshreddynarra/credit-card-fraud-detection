import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import EmptyStateCard from '../common/EmptyStateCard';

const AmountDistributionChart = ({ amountDistribution = [], amountStats = null }) => {
  if (!amountDistribution || amountDistribution.length === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Transaction Amount Distribution</h2>
            <p className="card-subtitle">Volume of transactions across dollar ranges</p>
          </div>
        </div>
        <EmptyStateCard
          title="Amount Distribution Unavailable"
          description="Dataset amount aggregates could not be loaded from the backend."
        />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Transaction Amount Distribution</h2>
          <p className="card-subtitle">
            All transactions grouped by dollar bucket (Median: $
            {amountStats?.overall?.median?.toFixed(2) ?? '—'}, Mean: $
            {amountStats?.overall?.mean?.toFixed(2) ?? '—'})
          </p>
        </div>
      </div>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={amountDistribution} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="bucket" interval={0} tick={{ fontSize: 10, fill: '#475569' }} />
            <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
            <Tooltip formatter={(val) => [Number(val).toLocaleString(), 'Transactions']} />
            <Bar dataKey="total_count" name="All Transactions" fill="#2563eb" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default AmountDistributionChart;
