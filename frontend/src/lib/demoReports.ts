import type { LatLng } from '../types';
import type { FloodReport, ReportResult } from '../services/apiClient';
import type { LiveSpot } from './liveReports';

/** Used in Demo mode when location is off or not exact. A fixed point in Tuol Kork. */
export const EXAMPLE_PLACE: LatLng = [11.572, 104.897];

/** When the simulated second rider reports, after the marker is on the map. */
export const SECOND_RIDER_MS = 4_000;

/**
 * A simulated report. It is kept in memory only, apart from the real ones, so nothing that
 * reads real reports can count it.
 */
export interface DemoSpot extends LiveSpot {
  /** The rider's place was not known. */
  example: boolean;
}

/** The simulated spot, or null: "dry" and "receded" show no marker, the same as real reports. */
export function demoSpot(report: FloodReport, at: LatLng | null, now: number): DemoSpot | null {
  if (report.kind !== 'water' && report.kind !== 'blocked') return null;
  return {
    at: at ?? EXAMPLE_PLACE,
    riders: 1,
    mixed: false,
    blocked: report.kind === 'blocked',
    depth: report.depth,
    lastReport: now,
    example: !at,
  };
}

/** The same spot after a second simulated rider reports the same thing. */
export const withSecondRider = (spot: DemoSpot, now: number): DemoSpot => ({ ...spot, riders: 2, lastReport: now });

/** The one way out for a report. In Demo mode it goes to `simulate` and never to `send`. */
export async function deliverReport(
  report: FloodReport,
  at: LatLng | null,
  demo: boolean,
  send: (report: FloodReport, at: LatLng) => Promise<ReportResult>,
  simulate: (spot: DemoSpot | null) => void,
): Promise<ReportResult> {
  if (demo) {
    simulate(demoSpot(report, at, Date.now()));
    return 'saved';
  }
  return at ? send(report, at) : 'failed';
}
