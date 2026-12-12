import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { ShieldAlert } from 'lucide-react';
import EmptyStateCard from '../common/EmptyStateCard';

const ConfusionMatrixChart = ({ confusionMatrix, modelDisplayName }) => {
  if (!confusionMatrix) {
    return (
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Test Set Outcome Breakdown</h2>
            <p className="card-subtitle">Confusion matrix counts for selected model</p>
          </div>
        </div>
        <EmptyStateCard
          icon={ShieldAlert}
          title="Outcome Breakdown Unavailable"
          description="Select a model to inspect its test-set true/false classification breakdown."
        />
      </div>
    );
  }

  const data = [
    { label: 'True Legit (TN)', count: confusionMatrix.tn ?? 0, color: '#16a34a' },
    { label: 'False Fraud (FP)', count: confusionMatrix.fp ?? 0, color: '#d97706' },
    { label: 'Missed Fraud (FN)', count: confusionMatrix.fn ?? 0, color: '#dc2626' },
    { label: 'Caught Fraud (TP)', count: confusionMatrix.tp ?? 0, color: '#2563eb' }
  ];

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Test Set Outcome Breakdown</h2>
          <p className="card-subtitle">
            {modelDisplayName ? `${modelDisplayName} confusion matrix counts` : 'Confusion matrix counts'}
          </p>
        </div>
      </div>
      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
            <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
            <Tooltip formatter={(val) => val.toLocaleString()} />
            <Bar dataKey="count" radius={[4, 4, 0, 0]}>
              {data.map((entry) => (
                <Cell key={entry.label} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default ConfusionMatrixChart;
