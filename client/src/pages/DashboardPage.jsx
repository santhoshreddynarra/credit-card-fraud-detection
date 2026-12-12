import React from 'react';
import DatasetStatsGrid from '../components/dashboard/DatasetStatsGrid';
import ServiceConnectivityCard from '../components/dashboard/ServiceConnectivityCard';
import ClassDistributionChart from '../components/charts/ClassDistributionChart';
import ModelComparisonChart from '../components/charts/ModelComparisonChart';
import ConfusionMatrixChart from '../components/charts/ConfusionMatrixChart';
import UnavailableChartCard from '../components/charts/UnavailableChartCard';
import ModelSelector from '../components/models/ModelSelector';
import ErrorAlert from '../components/common/ErrorAlert';
import { useModels } from '../context/ModelContext';
import { useSystemHealth } from '../hooks/useSystemHealth';

const DashboardPage = () => {
  const {
    models,
    modelsError,
    selectedModelSummary,
    selectedModelDetails,
    loadingMetrics,
    refreshModels
  } = useModels();
  const { health, loading: healthLoading, error: healthError, refreshHealth } = useSystemHealth();

  const splitSummary = selectedModelDetails?.metadata?.split_summary || null;
  const confusionMatrix = selectedModelDetails?.metrics?.test_metrics?.confusion_matrix || null;

  return (
    <div>
      <ErrorAlert
        message={healthError || modelsError}
        onRetry={() => {
          refreshHealth();
          refreshModels();
        }}
      />

      <ModelSelector />

      <DatasetStatsGrid splitSummary={splitSummary} loading={loadingMetrics} />

      <section className="grid-2" aria-label="Primary Fraud Analytics Charts">
        <ClassDistributionChart splitSummary={splitSummary} />
        <ModelComparisonChart models={models} />
      </section>

      <section className="grid-2" aria-label="Detailed Evaluation and Pending Distributions">
        <ConfusionMatrixChart
          confusionMatrix={confusionMatrix}
          modelDisplayName={selectedModelSummary?.display_name}
        />
        <UnavailableChartCard
          title="Amount & Time Distributions"
          subtitle="Transaction amount and temporal activity histograms"
          reason="Transaction-level amount and time distribution endpoints are not yet exposed by Express. Real charts will render here once a dataset analytics endpoint is added."
        />
      </section>

      <ServiceConnectivityCard
        health={health}
        loading={healthLoading}
        error={healthError}
        onRefresh={refreshHealth}
      />
    </div>
  );
};

export default DashboardPage;
