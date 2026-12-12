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
import { BarChart3 } from 'lucide-react';
import EmptyStateCard from '../common/EmptyStateCard';

const toPct = (val) => (typeof val === 'number' ? Number((val * 100).toFixed(2)) : 0);

const ModelComparisonChart = ({ models = [] }) => {
  if (!models || models.length === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Model Performance Comparison</h2>
            <p className="card-subtitle">Test-set metrics across trained models</p>
          </div>
        </div>
        <EmptyStateCard
          icon={BarChart3}
          title="No Model Metrics Available"
          description="Available models and saved evaluation metrics will appear once Express connects to FastAPI."
        />
      </div>
    );
  }

  const data = models.map((model) => ({
    name: model.display_name || model.model_name,
    Precision: toPct(model.metrics?.precision),
    Recall: toPct(model.metrics?.recall),
    'F1-Score': toPct(model.metrics?.f1_score),
    'ROC-AUC': toPct(model.metrics?.roc_auc),
    'PR-AUC': toPct(model.metrics?.pr_auc)
  }));

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Model Performance Comparison</h2>
          <p className="card-subtitle">Saved test-set metrics (%) fetched from GET /api/models</p>
        </div>
      </div>
      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
            <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12, fill: '#475569' }} />
            <Tooltip formatter={(val) => `${val}%`} />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar dataKey="Precision" fill="#2563eb" radius={[4, 4, 0, 0]} />
            <Bar dataKey="Recall" fill="#16a34a" radius={[4, 4, 0, 0]} />
            <Bar dataKey="F1-Score" fill="#7c3aed" radius={[4, 4, 0, 0]} />
            <Bar dataKey="ROC-AUC" fill="#0891b2" radius={[4, 4, 0, 0]} />
            <Bar dataKey="PR-AUC" fill="#d97706" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default ModelComparisonChart;
