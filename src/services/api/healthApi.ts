import type { BackendHealthStatus } from '../../types/domain';
import { apiRequest, ApiClientError } from './client';

export async function fetchBackendHealth(): Promise<BackendHealthStatus> {
  const res = await apiRequest<BackendHealthStatus>('/api/health');
  if (!res.ok) {
    throw new ApiClientError(`Health check returned HTTP ${res.status}`, res.status, 'health_error');
  }
  return res.data;
}
