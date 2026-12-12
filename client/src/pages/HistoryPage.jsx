import React, { useEffect, useState } from 'react';
import PageHeader from '../components/PageHeader';
import EmptyStateCard from '../components/EmptyStateCard';
import { fetchPredictionHistory } from '../services/healthService';

const HistoryPage = () => {
  const [records, setRecords] = useState([]);
  const [statusMessage, setStatusMessage] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const loadHistory = async () => {
      try {
        const result = await fetchPredictionHistory(20);
        if (!active) return;
        setRecords(result.data || []);
        setStatusMessage(result.message || '');
      } catch (err) {
        if (!active) return;
        setStatusMessage(
          err.response?.data?.message || err.message || 'Unable to query prediction history.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    loadHistory();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <PageHeader
        title="Prediction History"
        description="Audit log of scored transactions and batch upload metadata stored in MongoDB."
      />
      {loading ? (
        <div className="card">Loading prediction history...</div>
      ) : records.length === 0 ? (
        <EmptyStateCard
          title="No Stored Prediction Records"
          description={
            statusMessage ||
            'Prediction records will appear here once Phase 2 inference is enabled and transactions are scored.'
          }
        />
      ) : (
        <div className="card">
          <p className="card-subtitle">Total records loaded: {records.length}</p>
        </div>
      )}
    </div>
  );
};

export default HistoryPage;
