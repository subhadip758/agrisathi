import axios from 'axios';
import { toast } from 'react-toastify';
import {
  getApiBaseUrl,
  getMlApiBaseUrl,
  isCapacitorNative,
  probeAndSelectReachableHost,
} from '../utils/serverConfig';

// Create axios instance for backend API
const api = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 120000, 
  headers: {
    'Bypass-Tunnel-Reminder': 'true',
    'localtunnel-bypass-https': 'true',
    'ngrok-skip-browser-warning': 'true'
  },
});

// Create axios instance for ML API
export const mlApi = axios.create({
  baseURL: getMlApiBaseUrl(),
  timeout: 120000, 
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add token and keep native APK baseURL synced
api.interceptors.request.use(
  (config) => {
    if (isCapacitorNative()) {
      config.baseURL = getApiBaseUrl();
    }
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    const config = error.config;
    if (error.request && !error.response && config && !config._retriedFallback) {
      config._retriedFallback = true;
      if (isCapacitorNative()) {
        const discoveredHost = await probeAndSelectReachableHost();
        if (discoveredHost) {
          const nextBase = `http://${discoveredHost}:5180/api/v1`;
          api.defaults.baseURL = nextBase;
          mlApi.defaults.baseURL = `http://${discoveredHost}:8000/api`;
          try {
            return await api.request({ ...config, baseURL: nextBase });
          } catch (retryErr) {
            error = retryErr;
          }
        }
      } else {
        const fallbackBase =
          config.baseURL === '/api/v1'
            ? 'http://localhost:5180/api/v1'
            : '/api/v1';
        try {
          return await api.request({ ...config, baseURL: fallbackBase });
        } catch (retryErr) {
          error = retryErr;
        }
      }
    }

    // Background/polling calls pass { silent: true } so failed background sync never spams user toasts
    if (config?.silent) {
      return Promise.reject(error);
    }

    if (error.response) {
      const { status, data } = error.response;

      switch (status) {
        case 401:
          localStorage.removeItem('token');
          toast.error('Session expired. Please login again.', { toastId: 'auth-expired' });
          break;

        case 403:
          toast.error(data.message || 'You do not have permission to perform this action.', { toastId: 'auth-forbidden' });
          break;

        case 404:
          toast.error(data.message || 'Resource not found.');
          break;

        case 429:
          toast.error(data.message || 'Too many requests. Please try again later.', { toastId: 'rate-limit' });
          break;

        case 500:
          toast.error(data.message || 'Server error. Please try again later.', { toastId: 'server-error' });
          break;

        default:
          if (data.message) {
            toast.error(data.message);
          }
      }
    } else if (error.request) {
      toast.error('Network error. Please check your connection.', { toastId: 'agrisathi-network-error' });
    } else {
      toast.error('An unexpected error occurred.', { toastId: 'agrisathi-unexpected-error' });
    }

    return Promise.reject(error);
  }
);

// Helper function to handle file uploads
export const uploadFile = (endpoint, formData) => {
  return api.post(endpoint, formData, {
    timeout: 120000
  });
};

// Helper function to download file
export const downloadFile = async (endpoint, filename) => {
  try {
    const response = await api.get(endpoint, {
      responseType: 'blob',
      timeout: 120000
    });

    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (error) {
    toast.error('Failed to download file');
    throw error;
  }
};

export const handleApiError = (error) => {
  if (error.response) {
    return error.response.data.message || 'An error occurred';
  } else if (error.request) {
    return 'Network error. Please check your connection.';
  } else {
    return 'An unexpected error occurred';
  }
};

export const formatApiResponse = (response) => {
  if (response.data) {
    return response.data;
  }
  return response;
};

export default api;