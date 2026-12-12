import React from 'react';
import { NavLink } from 'react-router-dom';
import logoUrl from '../assets/logo.svg';

const NAV_ITEMS = [
  { to: '/', label: 'Analytics Overview', end: true },
  { to: '/predict', label: 'Single Prediction', end: false },
  { to: '/batch', label: 'Batch CSV Upload', end: false },
  { to: '/models', label: 'Model Comparison', end: false },
  { to: '/history', label: 'Prediction History', end: false }
];

const Sidebar = () => {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <img src={logoUrl} alt="FraudShield logo" className="sidebar-logo" />
        <div>
          <h2 className="sidebar-title">FraudShield</h2>
          <span className="sidebar-subtitle">Fraud Risk Analytics</span>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <span className="phase-pill">Phase 1 &bull; Architecture Ready</span>
      </div>
    </aside>
  );
};

export default Sidebar;
