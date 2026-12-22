const DEFAULT_API_URL = 'https://chork-v2-production.up.railway.app';
const apiBaseUrl = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).trim().replace(/\/+$/, '');

/**
 * Frontend configuration. Points to the Railway Rust backend by default
 * (override with VITE_API_URL if needed).
 */
/** ?demo=1 in the address shows "Simulate arrival" during a ride. Riders never see it. */
export const DEMO_MODE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('demo') === '1';

export const CONFIG = {
  apiBaseUrl,
  authProvider: apiBaseUrl ? ('api' as const) : ('demo' as const),
};
