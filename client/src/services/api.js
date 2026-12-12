import axios from 'axios';

const LOCALHOST_URL_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i;

const isLocalhostUrl = (url) => LOCALHOST_URL_REGEX.test(String(url || '').trim());

export const resolveApiConfig = ({
  rawEnvUrl = '',
  isProduction = false,
  pageProtocol = typeof window !== 'undefined' ? window.location?.protocol : ''
} = {}) => {
  const trimmed = String(rawEnvUrl || '').trim().replace(/\/+$/, '');

  if (isProduction) {
    if (!trimmed) {
      return {
        baseUrl: '',
        configError:
          'VITE_API_URL is not configured for production. Set VITE_API_URL to your deployed Express HTTPS URL and redeploy.'
      };
    }

    if (isLocalhostUrl(trimmed)) {
      return {
        baseUrl: '',
        configError:
          'VITE_API_URL cannot target localhost in production. Configure VITE_API_URL to your deployed Express HTTPS URL and redeploy.'
      };
    }

    if (pageProtocol === 'https:' && /^http:\/\//i.test(trimmed)) {
      return {
        baseUrl: trimmed,
        configError:
          'VITE_API_URL uses HTTP on an HTTPS page, causing browser mixed-content blocking. Use an HTTPS Express backend URL.'
      };
    }

    return { baseUrl: trimmed, configError: null };
  }

  return {
    baseUrl: trimmed || 'http://127.0.0.1:8000',
    configError: null
  };
};

const envApiUrl =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ||
  (typeof process !== 'undefined' && process.env?.VITE_API_URL) ||
  '';

const isProdBuild =
  typeof import.meta !== 'undefined' && Boolean(import.meta.env?.PROD);

const resolvedConfig = resolveApiConfig({
  rawEnvUrl: envApiUrl,
  isProduction: isProdBuild
});

const API_BASE_URL = resolvedConfig.baseUrl;
const API_CONFIG_ERROR = resolvedConfig.configError;

export const formatApiErrorMessage = (error, baseUrl = API_BASE_URL) => {
  if (error?.isApiConfigError) {
    return error.message;
  }

  if (error?.response) {
    const { status, data } = error.response;
    const serverMsg =
      (typeof data?.message === 'string' && data.message.trim()) ||
      (typeof data?.detail === 'string' && data.detail.trim()) ||
      (typeof data?.error === 'string' && data.error.trim());
    return serverMsg || `Express API request failed with HTTP ${status}.`;
  }

  const target = baseUrl || 'configured Express backend';

  if (error?.code === 'ECONNABORTED' || /timeout/i.test(error?.message || '')) {
    return `Request timed out waiting for ${target}. Hosted backends (e.g. Render) may take up to 30-50 seconds on cold start; please retry.`;
  }

  if (error?.message === 'Network Error' || !error?.response) {
    return `Unable to reach Express API at ${target} (blocked by CORS policy, mixed content, or server offline). Verify the backend URL and CORS CLIENT_URL setting.`;
  }

  return error?.message || 'Unexpected API communication error.';
};

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json'
  }
});

apiClient.interceptors.request.use((config) => {
  const effectiveBase = config.baseURL !== undefined ? config.baseURL : apiClient.defaults.baseURL;
  if (API_CONFIG_ERROR && !effectiveBase) {
    const err = new Error(API_CONFIG_ERROR);
    err.isApiConfigError = true;
    return Promise.reject(err);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const activeBase = error?.config?.baseURL || apiClient.defaults.baseURL || API_BASE_URL;
    error.message = formatApiErrorMessage(error, activeBase);
    return Promise.reject(error);
  }
);

export { API_BASE_URL, API_CONFIG_ERROR, isLocalhostUrl };
export default apiClient;
