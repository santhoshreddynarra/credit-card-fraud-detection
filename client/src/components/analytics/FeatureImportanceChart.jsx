import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { SlidersHorizontal } from 'lucide-react';
import { fetchModelFeatureImportance } from '../../services/analyticsService';
import LoadingState from '../common/LoadingState';
import ErrorAlert from '../common/ErrorAlert';
import EmptyStateCard from '../common/EmptyStateCard';
import StatusBadge from '../common/StatusBadge';

const FeatureImportanceChart = ({ selectedModel }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!selectedModel) {
      setData(null);
      return;
    }

    let cancelled = false;
    const loadImportance = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchModelFeatureImportance(selectedModel, 15);
        if (!cancelled) {
          setData(res.featureImportance || null);
        }
      } catch (err) {
        if (!cancelled) {
          setData(null);
          setError(
            err.response?.data?.message ||
              err.message ||
              'Failed to load model feature importance.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadImportance();
    return () => {
      cancelled = true;
    };
  }, [selectedModel]);

  if (!selectedModel) {
    return null;
  }

  const topFeatures = data?.top_features || [];
  const isLinear = Boolean(data?.signed_coefficients);

  return (
    <section className="card" style={{ marginBottom: '1.35rem' }} aria-label="Feature Importance">
      <div className="card-header">
        <div>
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <SlidersHorizontal size={18} color="#2563eb" />
            <span>
              {isLinear
                ? `Feature Influence (Signed Coefficients) — ${data?.display_name || selectedModel}`
                : `Model Feature Importance — ${data?.display_name || selectedModel}`}
            </span>
          </h2>
          <p className="card-subtitle">
            {data?.explanation || 'Top 15 most influential features used by the selected model.'}
          </p>
        </div>

        {data?.method ? <StatusBadge label={data.method} variant="info" /> : null}
      </div>

      <ErrorAlert message={error} />

      {loading ? (
        <LoadingState message="Loading model feature importance..." />
      ) : topFeatures.length === 0 ? (
        <EmptyStateCard
          title="Feature Importance Unavailable"
          description="Select an active trained model to view feature importance or coefficients."
        />
      ) : (
        <>
          <div style={{ width: '100%', height: '380px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topFeatures}
                layout="vertical"
                margin={{ top: 6, right: 24, left: 10, bottom: 6 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  dataKey={isLinear ? 'coefficient' : 'importance_pct'}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  unit={isLinear ? '' : '%'}
                />
                <YAxis
                  type="category"
                  dataKey="feature"
                  width={68}
                  interval={0}
                  tick={{ fontSize: 12, fill: '#0f172a', fontWeight: 600 }}
                />
                <Tooltip
                  formatter={(value, _name, item) => {
                    if (isLinear) {
                      const dir = item?.payload?.direction === 'increases_fraud_odds'
                        ? 'Increases fraud odds'
                        : 'Decreases fraud odds';
                      return [`${Number(value).toFixed(4)} (${dir})`, 'Log-Odds Coefficient'];
                    }
                    return [`${Number(value).toFixed(2)}%`, 'Relative Importance'];
                  }}
                />
                <Bar dataKey={isLinear ? 'coefficient' : 'importance_pct'} radius={[0, 4, 4, 0]}>
                  {topFeatures.map((entry) => {
                    let fill = '#2563eb';
                    if (isLinear) {
                      fill = entry.coefficient >= 0 ? '#dc2626' : '#16a34a';
                    }
                    return <Cell key={entry.feature} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="info-banner" style={{ marginTop: '0.85rem', marginBottom: 0 }}>
            <div>
              <strong>PCA &amp; Causality Note:</strong> {data?.pca_note} {data?.causality_note}
            </div>
            {data?.shap_status?.note ? (
              <div style={{ marginTop: '0.35rem' }}>
                <strong>SHAP Status:</strong> {data.shap_status.note}
              </div>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
};

export default FeatureImportanceChart;
