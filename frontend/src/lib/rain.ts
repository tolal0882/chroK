/** Rain now, or why there is no number. */
export type RainNow = { status: 'loading' } | { status: 'none' } | { status: 'ok'; mmPerHour: number };

interface RainSample {
  mm_per_hr: number;
  source: string;
  observed_at?: string;
}

/** Older than this is not "now". */
const MAX_AGE_MS = 45 * 60_000;

/**
 * Only a fresh Open-Meteo value counts as live rain. When Open-Meteo is down the server
 * sends a long-term average instead ("climatology…"), and that is not rain now.
 */
export function rainNowFrom(sample: RainSample | null, now: number): RainNow {
  if (!sample || !sample.source?.startsWith('open-meteo-live') || !sample.observed_at) return { status: 'none' };
  if (!Number.isFinite(sample.mm_per_hr)) return { status: 'none' };
  const age = now - Date.parse(`${sample.observed_at}:00+07:00`);
  if (!Number.isFinite(age) || Math.abs(age) > MAX_AGE_MS) return { status: 'none' };
  return { status: 'ok', mmPerHour: sample.mm_per_hr };
}
