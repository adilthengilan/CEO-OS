export const APP_CONFIG = {
  organizationId: (import.meta.env.VITE_ORGANIZATION_ID || 'org_ceo_os_dev').trim(),
  organizationName: 'Adziink Group',
  appName: 'CEO OS',
  ecosystemLabel: 'Adziink & Tamkin Express',
  currency: 'AED' as const,
  defaultAnnualTargetAed: 1_000_000,
  defaultMonthlyTargetAed: 83_333,
  dataMode: (import.meta.env.VITE_DATA_MODE === 'production' ? 'production' : 'demo-local') as
    | 'demo-local'
    | 'production',
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, ''),
  storageKey: 'ceo_os_workspace_v2',
  schemaVersion: 2,
} as const;
