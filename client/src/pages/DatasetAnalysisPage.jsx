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
import DatasetStatsGrid from '../components/dashboard/DatasetStatsGrid';
import ClassDistributionChart from '../components/charts/ClassDistributionChart';
import UnavailableChartCard from '../components/charts/UnavailableChartCard';
import ModelSelector from '../components/models/ModelSelector';
import ErrorAlert from '../components/common/ErrorAlert';
import EmptyStateCard from '../components/common/EmptyStateCard';
import { useModels } from '../context/ModelContext';

const DatasetAnalysisPage = () => {
  const { selectedModelDetails, loadingMetrics, modelsError, refreshModels } = useModels();
  const splitSummary = selectedModelDetails?.metadata?.split_summary || null;

  const splitChartData = splitSummary
    ? [
        {
          split: 'Train Split (80%)',
          Legitimate: splitSummary.train_class_distribution?.['0'] ?? 0,
          Fraudulent: splitSummary.train_class_distribution?.['1'] ?? 0
        },
        {
          split: 'Test Split (20%)',
          Legitimate: splitSummary.test_class_distribution?.['0'] ?? 0,
          Fraudulent: splitSummary.test_class_distribution?.['1'] ?? 0
        }
      ]
    : [];

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-intro-title">Kaggle Dataset Analysis</h2>
          <p className="page-intro-desc">
            Class distribution and stratified split figures derived from backend model metadata.
          </p>
        </div>
      </div>

      <ErrorAlert message={modelsError} onRetry={refreshModels} />

      <ModelSelector showMetricsPreview={false} />

      <DatasetStatsGrid splitSummary={splitSummary} loading={loadingMetrics} />

      <section className="grid-2">
        <ClassDistributionChart splitSummary={splitSummary} />

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Stratified Train / Test Split Counts</h2>
              <p className="card-subtitle">
                Deduplicated rows split prior to scaling to prevent data leakage
              </p>
            </div>
          </div>

          {splitChartData.length === 0 ? (
            <EmptyStateCard
              title="Split Metadata Unavailable"
              description="Connect the backend API and select an available model to view train/test counts."
            />
          ) : (
            <div className="chart-container">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={splitChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="split" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip formatter={(val) => val.toLocaleString()} />
                  <Legend />
                  <Bar dataKey="Legitimate" fill="#16a34a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Fraudulent" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      <section className="grid-3">
        <UnavailableChartCard
          title="Transaction Amounts"
          subtitle="Amount distribution across legitimate and fraud classes"
          reason="Awaiting backend dataset histogram endpoint for raw Amount buckets."
        />
        <UnavailableChartCard
          title="Transaction Time Patterns"
          subtitle="Hourly / elapsed-second transaction volume"
          reason="Awaiting backend temporal aggregation endpoint for Time series analysis."
        />
        <UnavailableChartCard
          title="PCA Feature Distributions"
          subtitle="Anonymized V1–V28 summary statistics"
          reason="Awaiting backend feature statistics endpoint. V1–V28 remain anonymized PCA components."
        />
      </section>
    </div>
  );
};

export default DatasetAnalysisPage;
