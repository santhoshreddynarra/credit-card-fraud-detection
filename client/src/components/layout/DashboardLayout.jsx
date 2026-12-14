import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopNavbar from './TopNavbar';
import { useSystemHealth } from '../../hooks/useSystemHealth';
import { useModels } from '../../context/ModelContext';

const ROUTE_META = {
  '/': {
    title: 'Dashboard Overview',
    subtitle: 'Dataset statistics, model performance summary, and system connectivity'
  },
  '/fraud-detection': {
    title: 'Fraud Detection',
    subtitle: 'Configure model selection for single transaction or batch CSV scoring'
  },
  '/models': {
    title: 'Model Comparison',
    subtitle: 'Benchmark trained Logistic Regression, Random Forest, and XGBoost models'
  },
  '/dataset-analysis': {
    title: 'Dataset Analysis',
    subtitle: 'Kaggle Credit Card Fraud class distribution and schema diagnostics'
  },
  '/history': {
    title: 'Prediction History',
    subtitle: 'Audit log of scored transactions and batch summaries stored in MongoDB'
  },
  '/settings': {
    title: 'System Settings',
    subtitle: 'API endpoints, demonstration thresholds, and runtime configuration'
  }
};

const DashboardLayout = ({ children }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const { health, error: healthError } = useSystemHealth();
  const { selectedModelSummary, selectedModel } = useModels();
  const selectedModelLabel = selectedModelSummary?.display_name || selectedModel || null;

  const meta = ROUTE_META[location.pathname] || ROUTE_META['/'];
  const backendUp = Boolean(health && !healthError && health.status === 'ok');
  const mlStatus = health?.mlService?.status;
  const mlUp = mlStatus === 'connected' && health?.mlService?.details?.models_loaded !== false;

  let apiStatusLabel = 'Checking API...';
  if (healthError) {
    apiStatusLabel = 'API Offline';
  } else if (backendUp && mlUp) {
    apiStatusLabel = 'API & ML Online';
  } else if (backendUp && mlStatus === 'incompatible') {
    apiStatusLabel = 'API Online • ML Misconfigured';
  } else if (backendUp && mlStatus === 'degraded') {
    apiStatusLabel = 'API Online • ML Degraded';
  } else if (backendUp) {
    apiStatusLabel = 'API Online • ML Offline';
  }

  return (
    <div className="dashboard-shell">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="workspace-area">
        <TopNavbar
          pageTitle={meta.title}
          pageSubtitle={meta.subtitle}
          onOpenMobileMenu={() => setMobileOpen(true)}
          apiStatusLabel={apiStatusLabel}
          apiConnected={backendUp && mlUp}
          selectedModelLabel={selectedModelLabel}
        />

        <main className="page-container">{children}</main>
      </div>
    </div>
  );
};

export default DashboardLayout;
