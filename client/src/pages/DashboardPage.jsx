import React, { useCallback, useEffect, useState } from 'react';
import DatasetStatsGrid from '../components/dashboard/DatasetStatsGrid';
import ServiceConnectivityCard from '../components/dashboard/ServiceConnectivityCard';
import ClassDistributionChart from '../components/charts/ClassDistributionChart';
import ModelComparisonChart from '../components/charts/ModelComparisonChart';
import ConfusionMatrixChart from '../components/charts/ConfusionMatrixChart';
import AmountDistributionChart from '../components/analytics/AmountDistributionChart';
import TimeActivityChart from '../components/analytics/TimeActivityChart';
import ModelSelector from '../components/models/ModelSelector';
import ErrorAlert from '../components/common/ErrorAlert';
import { useModels } from '../context/ModelContext';
import { useSystemHealth } from '../hooks/useSystemHealth';
import { fetchDatasetAnalytics } from '../services/analyticsService';

const DashboardPage = () => {
  const [datasetAnalytics, setDatasetAnalytics] = useState(null);
  const [datasetError, setDatasetError] = useState(null);

  const {
    models,
    modelsError,
    selectedModelSummary,
    selectedModelDetails,
    loadingMetrics,
    refreshModels
  } = useModels();
  const { health, loading: healthLoading, error: healthError, refreshHealth } = useSystemHealth();

  const loadDatasetOverview = useCallback(async () => {
    setDatasetError(null);
    try {
      const res = await fetchDatasetAnalytics('V14');
      setDatasetAnalytics(res.analytics || null);
    } catch (err) {
      setDatasetError(
        err.response?.data?.message ||
          err.message ||
          'Unable to load dataset analytics from Express.'
      );
    }
  }, []);

  useEffect(() => {
    loadDatasetOverview();
  }, [loadDatasetOverview]);

  const splitSummary = selectedModelDetails?.metadata?.split_summary || null;
  const confusionMatrix = selectedModelDetails?.metrics?.test_metrics?.confusion_matrix || null;

  return (
    <div>
      <ErrorAlert
        message={healthError || modelsError || datasetError}
        onRetry={() => {
          refreshHealth();
          refreshModels();
          loadDatasetOverview();
        }}
      />

      <ModelSelector />

      <DatasetStatsGrid
        datasetOverview={datasetAnalytics?.overview || null}
        splitSummary={splitSummary}
        loading={loadingMetrics && !datasetAnalytics}
      />

      <section className="grid-2" aria-label="Primary Fraud Analytics Charts">
        <ClassDistributionChart
          splitSummary={splitSummary}
          datasetOverview={datasetAnalytics?.overview || null}
        />
        <ModelComparisonChart models={models} />
      </section>

      <section className="grid-2" aria-label="Amount and Temporal Analytics">
        <AmountDistributionChart
          amountDistribution={datasetAnalytics?.amount_distribution || []}
          amountStats={datasetAnalytics?.amount_statistics || null}
        />
        <TimeActivityChart timeDistribution={datasetAnalytics?.time_distribution || []} />
      </section>

      <section className="grid-2" aria-label="Model Outcome and Service Status">
        <ConfusionMatrixChart
          confusionMatrix={confusionMatrix}
          modelDisplayName={selectedModelSummary?.display_name}
        />
        <ServiceConnectivityCard
          health={health}
          loading={healthLoading}
          error={healthError}
          onRefresh={refreshHealth}
        />
      </section>
    </div>
  );
};

export default DashboardPage;
