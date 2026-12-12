import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ModelProvider } from './context/ModelContext';
import DashboardLayout from './components/layout/DashboardLayout';
import DashboardPage from './pages/DashboardPage';
import FraudDetectionPage from './pages/FraudDetectionPage';
import ModelComparisonPage from './pages/ModelComparisonPage';
import DatasetAnalysisPage from './pages/DatasetAnalysisPage';
import PredictionHistoryPage from './pages/PredictionHistoryPage';
import SettingsPage from './pages/SettingsPage';

const App = () => {
  return (
    <BrowserRouter>
      <ModelProvider>
        <DashboardLayout>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/fraud-detection" element={<FraudDetectionPage />} />
            <Route path="/models" element={<ModelComparisonPage />} />
            <Route path="/dataset-analysis" element={<DatasetAnalysisPage />} />
            <Route path="/history" element={<PredictionHistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </DashboardLayout>
      </ModelProvider>
    </BrowserRouter>
  );
};

export default App;
