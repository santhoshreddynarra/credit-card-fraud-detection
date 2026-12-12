import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ModelProvider } from './context/ModelContext';
import DashboardLayout from './components/layout/DashboardLayout';
import LoadingState from './components/common/LoadingState';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const FraudDetectionPage = lazy(() => import('./pages/FraudDetectionPage'));
const ModelComparisonPage = lazy(() => import('./pages/ModelComparisonPage'));
const DatasetAnalysisPage = lazy(() => import('./pages/DatasetAnalysisPage'));
const PredictionHistoryPage = lazy(() => import('./pages/PredictionHistoryPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

const App = () => {
  return (
    <BrowserRouter>
      <ModelProvider>
        <DashboardLayout>
          <Suspense fallback={<LoadingState message="Loading page..." />}>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/fraud-detection" element={<FraudDetectionPage />} />
              <Route path="/models" element={<ModelComparisonPage />} />
              <Route path="/dataset-analysis" element={<DatasetAnalysisPage />} />
              <Route path="/history" element={<PredictionHistoryPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </DashboardLayout>
      </ModelProvider>
    </BrowserRouter>
  );
};

export default App;
