import { useCallback, useEffect, useState } from 'react';
import { fetchBackendHealth } from '../services/api/healthApi';
import type { BackendHealthStatus } from '../types/domain';

export function useBackendHealth() {
  const [health, setHealth] = useState<BackendHealthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchBackendHealth();
      setHealth(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach /api/health');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { health, error, loading, refresh };
}
