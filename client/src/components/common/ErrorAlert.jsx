import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

const ErrorAlert = ({ message, variant = 'error', onRetry = null }) => {
  if (!message) return null;

  return (
    <div className={`alert-box${variant === 'warn' ? ' warn' : ''}`} role="alert">
      <div className="alert-box-content">
        <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
        <span>{message}</span>
      </div>
      {onRetry ? (
        <button type="button" className="btn" onClick={onRetry}>
          <RefreshCw size={14} />
          <span>Retry</span>
        </button>
      ) : null}
    </div>
  );
};

export default ErrorAlert;
