import { useEffect, useState } from 'react';
import type { ConsolidatedRevenueBreakdown, DivisionFilterScope } from '../../shared/domain/models';
import { companyDataApi } from '../services/api/companyDataApi';

export interface RevenueSummaryState {
  data: ConsolidatedRevenueBreakdown | null;
  loading: boolean;
  error: string | null;
}

/**
 * Loads consolidated integer-fils revenue stages and planning targets from
 * GET /api/revenue/summary scoped to the active Division Scope.
 * Falls back cleanly to error state if the backend is unavailable.
 */
export function useRevenueSummary(divisionScope: DivisionFilterScope): RevenueSummaryState {
  const [state, setState] = useState<RevenueSummaryState>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;
    setState((prev) => ({ ...prev, loading: true, error: null }));

    companyDataApi
      .getRevenueSummary(divisionScope)
      .then((res) => {
        if (!active) return;
        setState({ data: res.data, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setState({
          data: null,
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to load revenue summary.',
        });
      });

    return () => {
      active = false;
    };
  }, [divisionScope]);

  return state;
}
