import React from 'react';

const StatusBadge = ({ label, variant = 'neutral' }) => {
  return <span className={`status-badge ${variant}`}>{label}</span>;
};

export default StatusBadge;
