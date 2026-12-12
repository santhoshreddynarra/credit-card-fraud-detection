import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import DashboardPage from './pages/DashboardPage';
import PredictPage from './pages/PredictPage';
import BatchPredictPage from './pages/BatchPredictPage';
import ModelComparisonPage from './pages/ModelComparisonPage';
import HistoryPage from './pages/HistoryPage';

const App = () => {
  return (
    <BrowserRouter>
      <MainLayout>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/predict" element={<PredictPage />} />
          <Route path="/batch" element={<BatchPredictPage />} />
          <Route path="/models" element={<ModelComparisonPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </MainLayout>
    </BrowserRouter>
  );
};

export default App;
