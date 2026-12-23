import type { Copy } from '../i18n';
import type { LatLng } from '../types';
import { distanceMeters } from './geometry';

/** One spot that riders say is wet or blocked now. The server joins reports within 100 m. */
export interface LiveSpot {
  at: LatLng;
  riders: number;
  /** Some riders say this spot is dry. */
  mixed: boolean;
  blocked: boolean;
  depth: 'ankle' | 'hub' | 'exhaust' | 'knee' | null;
  lastReport: number;
}

/** After a failed load the last known spots stay, with their real age. */
export interface LiveReports {
  status: 'loading' | 'failed' | 'ok';
  spots: LiveSpot[];
}

export const KEEP_MS = 3 * 3_600_000;
const SAME_SPOT_M = 100;
const DEPTHS: unknown[] = ['ankle', 'hub', 'exhaust', 'knee'];

/** Reads the server's answer, or throws. */
export function parseLiveReports(json: unknown): LiveSpot[] {
  const spots = (json as { spots?: unknown } | null)?.spots;
  if (!Array.isArray(spots)) throw new Error('no spots');
  return spots.map((spot): LiveSpot => {
    const lastReport = Date.parse(spot?.last_report);
    if (![spot?.lat, spot?.lng, spot?.riders, lastReport].every(Number.isFinite) || spot.riders < 1) throw new Error('broken spot');
    return {
      at: [spot.lat, spot.lng],
      riders: spot.riders,
      mixed: spot.mixed === true,
      blocked: spot.blocked === true,
      depth: DEPTHS.includes(spot.depth) ? spot.depth : null,
      lastReport,
    };
  });
}

/** "2 riders reported water, 5 min ago". The app always sends a depth with water, so blocked without a depth has no water. */
export function liveTitle(copy: Copy, spot: LiveSpot, now: number): string {
  const what = !spot.blocked ? 'water' : spot.depth ? 'both' : 'blocked';
  return copy.liveTitle(spot.riders, what, Math.max(0, Math.floor((now - spot.lastReport) / 60_000)));
}

/** The nearest spot within `meters`, or undefined. */
export function nearestSpot(spots: LiveSpot[], at: LatLng, meters = SAME_SPOT_M): LiveSpot | undefined {
  return spots
    .filter((spot) => distanceMeters(spot.at, at) <= meters)
    .sort((a, b) => distanceMeters(a.at, at) - distanceMeters(b.at, at))[0];
}
