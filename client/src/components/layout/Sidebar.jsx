import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Database,
  History,
  LayoutDashboard,
  Settings,
  ShieldAlert
} from 'lucide-react';
import logoUrl from '../../assets/logo.svg';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/fraud-detection', label: 'Fraud Detection', icon: ShieldAlert, end: false },
  { to: '/models', label: 'Model Comparison', icon: BarChart3, end: false },
  { to: '/dataset-analysis', label: 'Dataset Analysis', icon: Database, end: false },
  { to: '/history', label: 'Prediction History', icon: History, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false }
];

const Sidebar = ({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) => {
  const sidebarClass = [
    'sidebar',
    collapsed ? 'collapsed' : '',
    mobileOpen ? 'mobile-open' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <div
        className={`sidebar-backdrop${mobileOpen ? ' visible' : ''}`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside className={sidebarClass}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <img src={logoUrl} alt="FraudShield logo" className="sidebar-logo" />
            {!collapsed ? (
              <div className="sidebar-brand-text">
                <h2 className="sidebar-title">FraudShield</h2>
                <span className="sidebar-subtitle">Credit Risk Console</span>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Primary Navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onCloseMobile}
              title={collapsed ? label : undefined}
              className={({ isActive }) => `sidebar-nav-link${isActive ? ' active' : ''}`}
            >
              <Icon size={18} strokeWidth={2} />
              {!collapsed ? <span>{label}</span> : null}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-footer-tag">
            <Activity size={15} />
            {!collapsed ? <span>MERN + FastAPI ML</span> : null}
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
