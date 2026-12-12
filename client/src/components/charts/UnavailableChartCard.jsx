import React from 'react';
import { BarChart2 } from 'lucide-react';
import EmptyStateCard from '../common/EmptyStateCard';

const UnavailableChartCard = ({ title, subtitle, reason }) => {
  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">{title}</h2>
          {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
        </div>
      </div>
      <EmptyStateCard
        icon={BarChart2}
        title="Dataset Histogram Endpoint Pending"
        description={
          reason ||
          'No transaction-level distribution API endpoint is exposed yet. FraudShield avoids fabricating or hardcoding chart values.'
        }
      />
    </div>
  );
};

export default UnavailableChartCard;
