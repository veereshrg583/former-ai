import { apiClient } from './apiClient';

export interface BackendHealthInfo {
  status: string;
  historical: boolean;
  markets: string[];
}

export async function fetchBackendHealth(
  signal?: AbortSignal
): Promise<BackendHealthInfo> {
  const { data } = await apiClient.get<BackendHealthInfo>('/health', {
    signal,
  });
  return data;
}
