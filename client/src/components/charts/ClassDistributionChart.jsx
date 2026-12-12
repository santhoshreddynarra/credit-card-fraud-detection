import React from 'react';
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Database } from 'lucide-react';
import EmptyStateCard from '../common/EmptyStateCard';

const ClassDistributionChart = ({ splitSummary }) => {
  const trainLegit = splitSummary?.train_class_distribution?.['0'];
  const trainFraud = splitSummary?.train_class_distribution?.['1'];
  const testLegit = splitSummary?.test_class_distribution?.['0'];
  const testFraud = splitSummary?.test_class_distribution?.['1'];

  const hasData =
    typeof trainLegit === 'number' &&
    typeof trainFraud === 'number' &&
    typeof testLegit === 'number' &&
    typeof testFraud === 'number';

  if (!hasData) {
    return (
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Fraud vs Legitimate Distribution</h2>
            <p className="card-subtitle">Class breakdown from trained model split metadata</p>
          </div>
        </div>
        <EmptyStateCard
          icon={Database}
          title="Distribution Unavailable"
          description="Select an active model or ensure the Express backend can fetch model metadata."
        />
      </div>
    );
  }

  const legitimateTotal = trainLegit + testLegit;
  const fraudTotal = trainFraud + testFraud;
  const chartData = [
    { name: 'Legitimate (Class 0)', value: legitimateTotal, color: '#16a34a' },
    { name: 'Fraudulent (Class 1)', value: fraudTotal, color: '#dc2626' }
  ];

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Fraud vs Legitimate Distribution</h2>
          <p className="card-subtitle">
            Deduplicated dataset totals ({(legitimateTotal + fraudTotal).toLocaleString()} transactions)
          </p>
        </div>
      </div>
      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={62}
              outerRadius={96}
              paddingAngle={2}
            >
              {chartData.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip formatter={(val) => val.toLocaleString()} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default ClassDistributionChart;
