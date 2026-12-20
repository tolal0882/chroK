import { FORECAST_STEPS } from './floodRisk';
import type { RouteWater } from './routeWater';
import type { FloodSpot } from '../types';

/** The one place the forecast panel follows for the whole hour, and its depth at each step. */
export interface ForecastFocus {
  spot: number | null;
  depths: number[];
}

/**
 * The 5 depths come from homeSummary().header. When the named place changes between steps,
 * the panel follows the one that gets deepest in the hour, so all 5 bars are about one place.
 * A step whose header names that place keeps the header's depth; any other step uses the
 * place's own forecast, which is also what its map label shows.
 */
export function forecastFocus(header: RouteWater[], spots: FloodSpot[]): ForecastFocus {
  const steps = [...FORECAST_STEPS];
  const depthAt = (spot: number, s: number) => (header[s]?.spot === spot ? header[s].cm : (spots[spot]?.d[s] ?? 0));
  const named = [...new Set(header.map((w) => w?.spot).filter((i): i is number => i !== null && i !== undefined && Boolean(spots[i])))];
  if (!named.length) return { spot: null, depths: steps.map((s) => header[s]?.cm ?? 0) };
  let spot = named[0];
  let deepest = -1;
  for (const i of named) {
    const top = Math.max(...steps.map((s) => depthAt(i, s)));
    if (top > deepest) {
      deepest = top;
      spot = i;
    }
  }
  return { spot, depths: steps.map((s) => depthAt(spot, s)) };
}

export type AdviceKey = 'deep' | 'avoid' | 'dry' | 'deeper' | 'soon' | 'none';

/**
 * One advice line, in this order (from the design's advice()):
 * over the vehicle's second mark, 25 cm+, 10 cm+ (dry route only when it really is dry),
 * any water now, water later in the hour, no water.
 */
export function adviceKey(depths: number[], step: number, exhaustCm: number, homeRouteDry: boolean): AdviceKey {
  const cm = depths[step] ?? 0;
  if (cm >= exhaustCm) return 'deep';
  if (cm >= 25) return 'avoid';
  if (cm >= 10) return homeRouteDry ? 'dry' : 'avoid';
  if (cm > 0) return 'deeper';
  return Math.max(0, ...depths) > 0 ? 'soon' : 'none';
}

/** Trend of the chosen step against the one before it. */
export function trendOf(depths: number[], step: number): 'now' | 'up' | 'down' | 'same' {
  if (step === 0) return 'now';
  const cm = depths[step] ?? 0;
  const before = depths[step - 1] ?? 0;
  return cm > before ? 'up' : cm < before ? 'down' : 'same';
}
