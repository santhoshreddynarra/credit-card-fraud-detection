import React from 'react';
import { Loader2 } from 'lucide-react';

const LoadingState = ({ message = 'Loading data...' }) => {
  return (
    <div className="loading-state-box" role="status" aria-live="polite">
      <Loader2 size={18} className="spin" />
      <span>{message}</span>
    </div>
  );
};

export default LoadingState;
