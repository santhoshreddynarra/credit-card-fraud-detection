import React from 'react';
import { Cpu, Menu, Radio } from 'lucide-react';

const TopNavbar = ({
  pageTitle,
  pageSubtitle,
  onOpenMobileMenu,
  apiStatusLabel,
  apiConnected,
  selectedModelLabel
}) => {
  return (
    <header className="top-navbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={18} />
        </button>

        <div className="topbar-title-group">
          <h1 className="topbar-title">{pageTitle}</h1>
          {pageSubtitle ? <p className="topbar-subtitle">{pageSubtitle}</p> : null}
        </div>
      </div>

      <div className="topbar-right">
        <div className="topbar-pill" title="Backend API & ML Service connectivity">
          <Radio
            size={14}
            color={apiConnected ? '#16a34a' : '#dc2626'}
          />
          <span>{apiStatusLabel}</span>
        </div>

        <div className="topbar-pill model-pill" title="Active selected ML model">
          <Cpu size={14} />
          <span>Model: {selectedModelLabel || 'None selected'}</span>
        </div>
      </div>
    </header>
  );
};

export default TopNavbar;
