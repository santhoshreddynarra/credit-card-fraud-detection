import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { fetchModelMetrics, fetchModels } from '../services/modelService';

const STORAGE_KEY = 'fraudshield_selected_model';

const ModelContext = createContext(null);

export const ModelProvider = ({ children }) => {
  const [models, setModels] = useState([]);
  const [loadErrors, setLoadErrors] = useState({});
  const [loadingModels, setLoadingModels] = useState(true);
  const [modelsError, setModelsError] = useState(null);

  const [selectedModel, setSelectedModel] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [selectedModelDetails, setSelectedModelDetails] = useState(null);
  const [loadingMetrics, setLoadingMetrics] = useState(false);
  const [metricsError, setMetricsError] = useState(null);

  const refreshModels = useCallback(async () => {
    setLoadingModels(true);
    setModelsError(null);
    try {
      const data = await fetchModels();
      const discovered = Array.isArray(data.models) ? data.models : [];
      setModels(discovered);
      setLoadErrors(data.loadErrors || {});

      setSelectedModel((prev) => {
        if (prev && discovered.some((m) => m.model_name === prev)) {
          return prev;
        }
        const fallback = discovered[0]?.model_name || '';
        try {
          if (fallback) {
            localStorage.setItem(STORAGE_KEY, fallback);
          } else {
            localStorage.removeItem(STORAGE_KEY);
          }
        } catch {
          // Ignore storage restrictions
        }
        return fallback;
      });
    } catch (err) {
      setModels([]);
      setLoadErrors({});
      setSelectedModel('');
      setSelectedModelDetails(null);
      setModelsError(
        err.response?.data?.message ||
          err.message ||
          'Unable to fetch available ML models from Express API.'
      );
    } finally {
      setLoadingModels(false);
    }
  }, []);

  useEffect(() => {
    refreshModels();
  }, [refreshModels]);

  useEffect(() => {
    if (!selectedModel) {
      setSelectedModelDetails(null);
      setMetricsError(null);
      return;
    }

    let cancelled = false;
    const loadSelectedMetrics = async () => {
      setLoadingMetrics(true);
      setMetricsError(null);
      try {
        const res = await fetchModelMetrics(selectedModel);
        if (!cancelled) {
          setSelectedModelDetails(res.model || null);
        }
      } catch (err) {
        if (!cancelled) {
          setSelectedModelDetails(null);
          setMetricsError(
            err.response?.data?.message ||
              err.message ||
              `Failed to load metrics for '${selectedModel}'.`
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingMetrics(false);
        }
      }
    };

    loadSelectedMetrics();
    return () => {
      cancelled = true;
    };
  }, [selectedModel]);

  const selectModel = useCallback((modelName) => {
    setSelectedModel(modelName);
    try {
      if (modelName) {
        localStorage.setItem(STORAGE_KEY, modelName);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const selectedModelSummary = useMemo(
    () => models.find((item) => item.model_name === selectedModel) || null,
    [models, selectedModel]
  );

  const value = useMemo(
    () => ({
      models,
      loadErrors,
      loadingModels,
      modelsError,
      selectedModel,
      selectedModelSummary,
      selectedModelDetails,
      loadingMetrics,
      metricsError,
      selectModel,
      refreshModels
    }),
    [
      models,
      loadErrors,
      loadingModels,
      modelsError,
      selectedModel,
      selectedModelSummary,
      selectedModelDetails,
      loadingMetrics,
      metricsError,
      selectModel,
      refreshModels
    ]
  );

  return <ModelContext.Provider value={value}>{children}</ModelContext.Provider>;
};

export const useModels = () => {
  const ctx = useContext(ModelContext);
  if (!ctx) {
    throw new Error('useModels must be used inside a ModelProvider');
  }
  return ctx;
};
