export const ENV = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api/v1',
  apiCredentials: (import.meta.env.VITE_API_CREDENTIALS ?? 'include') as RequestCredentials,
  useMocks: (import.meta.env.VITE_USE_MOCKS ?? 'true') !== 'false',
  mockLatencyMs: Number(import.meta.env.VITE_MOCK_LATENCY_MS ?? 180),
  mockErrorRate: Number(import.meta.env.VITE_MOCK_ERROR_RATE ?? 0),
  enableDemoRoleSwitch: (import.meta.env.VITE_ENABLE_DEMO_ROLE_SWITCH ?? 'true') !== 'false',
} as const;
