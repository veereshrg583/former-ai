import axios, { AxiosError } from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() ||
  import.meta.env.VITE_AI_BACKEND_URL?.trim() ||
  (import.meta.env.PROD ? window.location.origin : 'http://localhost:8000');

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 12000,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
});

export interface ApiErrorInfo {
  kind: 'canceled' | 'timeout' | 'http' | 'offline';
  status?: number;
  message: string;
}

export function extractApiError(err: unknown): ApiErrorInfo {
  if (axios.isCancel(err) || (err as { name?: string })?.name === 'CanceledError' || (err as { name?: string })?.name === 'AbortError') {
    return { kind: 'canceled', message: 'Request canceled.' };
  }
  if (axios.isAxiosError(err)) {
    const ax = err as AxiosError<{ detail?: string }>;
    if (ax.code === 'ECONNABORTED') {
      return { kind: 'timeout', message: 'Backend request timed out.' };
    }
    if (ax.response) {
      const detail = ax.response.data?.detail;
      return {
        kind: 'http',
        status: ax.response.status,
        message: detail || `Backend returned HTTP ${ax.response.status}.`,
      };
    }
    return {
      kind: 'offline',
      message: `Unable to reach unified backend at ${API_BASE_URL}.`,
    };
  }
  return {
    kind: 'offline',
    message: err instanceof Error ? err.message : 'Unexpected network error.',
  };
}
