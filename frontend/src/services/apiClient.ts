import { CONFIG, DEMO_MODE } from '../config';
import { KEEP_MS, parseLiveReports, type LiveSpot } from '../lib/liveReports';
import { readSession } from './session';

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = readSession()?.accessToken;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function cacheScope(): string {
  const token = readSession()?.accessToken;
  return token ? token.slice(-10) : 'anon';
}

const MAX_CACHE_ENTRIES = 120;
const inFlight = new Map<string, Promise<unknown>>();
const ttlCache = new Map<string, { expiresAt: number; value: unknown }>();

function getCached<T>(key: string): T | undefined {
  const entry = ttlCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    ttlCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function setCached(key: string, value: unknown, ttlMs: number): void {
  if (ttlMs <= 0 || value === null || value === undefined) return;
  if (ttlCache.size >= MAX_CACHE_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of ttlCache) {
      if (now > v.expiresAt) ttlCache.delete(k);
    }
    if (ttlCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = ttlCache.keys().next().value;
      if (oldest !== undefined) ttlCache.delete(oldest);
    }
  }
  ttlCache.set(key, { expiresAt: Date.now() + ttlMs, value });
}

export function clearApiCache(): void {
  ttlCache.clear();
}

/**
 * Runs a polling task on `intervalMs` while the page is visible, pausing
 * background network timers whenever `document.hidden` becomes true and
 * refreshing immediately upon return if `intervalMs` has elapsed.
 */
export function startVisibilityPolling(
  task: () => void,
  intervalMs: number,
  options: { runImmediately?: boolean } = {},
): () => void {
  const { runImmediately = true } = options;
  let timer: number | null = null;
  let lastRunAt = 0;
  let stopped = false;

  const invoke = () => {
    if (stopped) return;
    lastRunAt = Date.now();
    task();
  };

  const stopTimer = () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };

  const startTimer = () => {
    stopTimer();
    if (stopped) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    timer = window.setInterval(invoke, intervalMs);
  };

  const onVisibilityChange = () => {
    if (stopped) return;
    if (document.hidden) {
      stopTimer();
      return;
    }
    if (Date.now() - lastRunAt >= intervalMs) {
      invoke();
    }
    startTimer();
  };

  if (typeof document === 'undefined' || !document.hidden) {
    if (runImmediately) invoke();
    startTimer();
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  return () => {
    stopped = true;
    stopTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
}

export interface RainNowcastResponse {
  mm_per_hr: number;
  source: string;
  /** Phnom Penh time, "2026-12-22T17:45". */
  observed_at?: string;
}

/** The server also sends water depths and traffic. They come from models trained on random numbers, so they are left out here. */
export interface RemoteRouteOption {
  kind: 'dry' | 'fast' | 'alt';
  eta_min: number;
  distance_km: number;
  coordinates: [number, number][];
}

export interface RemotePlace {
  id: number;
  name: string;
  name_km: string;
  category: string;
  subcategory: string;
  sub: string;
  address: string;
  lat: number;
  lng: number;
  elevation_m: number;
}

/** A request with no answer by then counts as failed, so nothing on screen waits forever. */
const REQUEST_TIMEOUT_MS = 15_000;

/** Fetches JSON from the backend. Returns null on an error status; throws on a network error or timeout. */
async function requestJson<T>(path: string, init: RequestInit): Promise<T | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${CONFIG.apiBaseUrl}${path}`, { ...init, signal: abort.signal });
    return res.ok ? ((await res.json()) as T) : null;
  } finally {
    clearTimeout(timer);
  }
}

async function getJson<T>(path: string, ttlMs = 0): Promise<T | null> {
  if (!CONFIG.apiBaseUrl) return null;
  const key = `GET:${cacheScope()}:${path}`;
  if (ttlMs > 0) {
    const cached = getCached<T>(key);
    if (cached !== undefined) return cached;
  }
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T | null>;

  const req = (async (): Promise<T | null> => {
    try {
      const data = await requestJson<T>(path, { headers: authHeaders() });
      if (ttlMs > 0 && data !== null) setCached(key, data, ttlMs);
      return data;
    } catch {
      return null;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, req);
  return req;
}

export const fetchRainNowcast = () => getJson<RainNowcastResponse>('/flood/rain', 10_000);
export const searchLivePlaces = (query: string, limit = 25) =>
  getJson<RemotePlace[]>(`/places/search?q=${encodeURIComponent(query.trim())}&limit=${limit}`, 30_000);
export const fetchNearbyPlaces = (lat: number, lng: number, category?: string, limit = 25) =>
  getJson<RemotePlace[]>(
    `/places/nearby?lat=${lat}&lng=${lng}&limit=${limit}${category ? `&category=${encodeURIComponent(category)}` : ''}`,
    30_000,
  );

export async function planLiveRoute(body: {
  origin_lat: number;
  origin_lng: number;
  dest_lat: number;
  dest_lng: number;
  vehicle: string;
}): Promise<RemoteRouteOption[] | null> {
  if (!CONFIG.apiBaseUrl) return null;
  const key = `POST:${cacheScope()}:/routes/plan:${body.origin_lat.toFixed(5)},${body.origin_lng.toFixed(5)}->${body.dest_lat.toFixed(5)},${body.dest_lng.toFixed(5)}:${body.vehicle}`;
  const cached = getCached<RemoteRouteOption[]>(key);
  if (cached !== undefined) return cached;
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<RemoteRouteOption[] | null>;

  const req = (async (): Promise<RemoteRouteOption[] | null> => {
    try {
      const data = await requestJson<RemoteRouteOption[]>('/routes/plan', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ...body, step: 0 }),
      });
      if (data?.length) setCached(key, data, 8_000);
      return data;
    } catch {
      return null;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, req);
  return req;
}

function getTelemetrySessionId(): string {
  try {
    const existing = sessionStorage.getItem('chrok-sid');
    if (existing) return existing;
    const id = `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('chrok-sid', id);
    return id;
  } catch {
    return 's-anon';
  }
}

/** Non-blocking real user action tracking stored in PostgreSQL + Redis on Railway. */
export function trackUserAction(
  action: string,
  payload: Record<string, unknown> = {},
  coords?: [number, number] | null,
): void {
  if (!CONFIG.apiBaseUrl) return;
  try {
    void fetch(`${CONFIG.apiBaseUrl}/events/track`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      keepalive: true,
      body: JSON.stringify({
        session_id: getTelemetrySessionId(),
        action,
        lat: coords ? coords[0] : null,
        lng: coords ? coords[1] : null,
        payload,
      }),
    }).catch(() => {});
  } catch {
    /* Never block UI on telemetry errors. */
  }
}

/** What a rider saw on the road. `depth` only comes with water. */
export interface FloodReport {
  kind: 'water' | 'blocked' | 'receded' | 'dry';
  depth: 'ankle' | 'hub' | 'exhaust' | 'knee' | null;
}

/**
 * One id for a rider's reports for 3 hours, also after the app is closed and opened again.
 * With a new id each time, one rider would be counted as two.
 */
function reporterId(): string {
  const now = Date.now();
  try {
    const [id, usedAt] = (localStorage.getItem('chrok-reporter') ?? '').split(' ');
    const keep = id && now - Number(usedAt) < KEEP_MS ? id : `r-${crypto.randomUUID()}`;
    localStorage.setItem('chrok-reporter', `${keep} ${now}`);
    return keep;
  } catch {
    return getTelemetrySessionId();
  }
}

export type ReportResult = 'saved' | 'limit' | 'failed';

/**
 * Saves a rider's road report. "saved" only when the server says the database kept it.
 * Reports made in demo mode are marked, so they can be left out of real data.
 */
export async function sendFloodReport(report: FloodReport, at: [number, number]): Promise<ReportResult> {
  if (!CONFIG.apiBaseUrl) return 'failed';
  try {
    const res = await fetch(`${CONFIG.apiBaseUrl}/events/track`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        session_id: reporterId(),
        action: 'flood_report',
        lat: at[0],
        lng: at[1],
        payload: { ...report, demo: DEMO_MODE },
      }),
    });
    if (res.status === 429) return 'limit';
    return res.ok && ((await res.json()) as { stored_postgres?: boolean }).stored_postgres === true ? 'saved' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Spots riders reported in the last 3 hours. Throws when they could not load: that is not the same as none. */
export async function fetchLiveReports(): Promise<LiveSpot[]> {
  if (!CONFIG.apiBaseUrl) throw new Error('no server');
  return parseLiveReports(await requestJson('/flood/reports', {}));
}
