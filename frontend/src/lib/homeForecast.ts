import { FORECAST_STEPS } from './floodRisk';
import { distanceMeters } from './geometry';
import type { RouteWater } from './routeWater';
import type { FloodSpot, LatLng, RouteKind, RouteModel } from '../types';

/** Water this deep within the hour turns a dry home screen into "Water coming". */
export const WATER_COMING_CM = 10;

export type HomeKind = 'now' | 'coming' | 'dry';

export interface HomeRow {
  spot: number;
  cm: number;
  /** The street is on the way home (only with a saved home). */
  onWay: boolean;
  distM: number;
}

export interface HomeSummary {
  kind: HomeKind;
  /** True when the answer is about the trip to the saved home; false names the nearest street. */
  onWay: boolean;
  /** The step the answer is about: 0 for "now", the first wet step for "coming". */
  step: number;
  cm: number;
  spot: number | null;
  distM: number;
  /** Last step the trip home is still dry, counting from now; null when there is none. */
  leaveBy: number | null;
  /** With water now on the way home: the quickest route that has no water. */
  dryRoute: { kind: RouteKind; minutes: number } | null;
  /** The way home has no water at any step. */
  allDry: boolean;
  /** What the forecast card says at each step: water on the way home, or the deepest street. */
  header: RouteWater[];
  /** Streets with water at `step`, never 0 cm. */
  rows: HomeRow[];
}

interface Input {
  spots: FloodSpot[];
  origin: LatLng;
  /** Routes to the saved home, or null for a guest (or when no route could be found). */
  route: RouteModel | null;
  water: (route: RouteModel, kind: RouteKind, step: number) => RouteWater;
  eta: (route: RouteModel, kind: RouteKind, step: number) => number;
}

const MAX_ROWS = 5;
const kmOf = (route: RouteModel, kind: RouteKind) => (kind === 'fast' ? route.fk : kind === 'alt' ? route.ak : route.dk);

function deepestSpot(spots: FloodSpot[], step: number): RouteWater {
  let cm = 0;
  let spot: number | null = null;
  spots.forEach((s, i) => {
    const d = s.d[step] ?? 0;
    if (d > cm) {
      cm = d;
      spot = i;
    }
  });
  return { cm, spot };
}

function rowsAt(spots: FloodSpot[], origin: LatLng, step: number, onWay: Set<number>, routeAt?: RouteWater): HomeRow[] {
  return spots
    .map((s, i) => ({
      spot: i,
      cm: routeAt && routeAt.spot === i ? routeAt.cm : (s.d[step] ?? 0),
      onWay: onWay.has(i),
      distM: distanceMeters(origin, s.p),
    }))
    .filter((r) => r.cm > 0)
    .sort((a, b) => Number(b.onWay) - Number(a.onWay) || (onWay.size ? b.cm - a.cm : a.distM - b.distM))
    .slice(0, MAX_ROWS);
}

/** Picks the home screen version from the forecast. */
export function homeSummary({ spots, origin, route, water, eta }: Input): HomeSummary {
  const steps = [...FORECAST_STEPS];
  const dist = (i: number | null) => (i === null ? 0 : distanceMeters(origin, spots[i].p));

  if (route && !route.placeholder) {
    const kinds = route.availableKinds?.length ? route.availableKinds : (['dry'] as RouteKind[]);
    /* "The way home" is the usual road: the shortest one. */
    const usual = [...kinds].sort((a, b) => kmOf(route, a) - kmOf(route, b))[0];
    const way = steps.map((s) => water(route, usual, s));
    const best = steps.map((s) => Math.min(...kinds.map((k) => water(route, k, s).cm)));
    const onWay = new Set(way.map((w) => w.spot).filter((i): i is number => i !== null));
    const firstWet = steps.findIndex((s) => s > 0 && way[s].cm >= WATER_COMING_CM);
    let leaveBy: number | null = null;
    for (const s of steps) {
      if (best[s] > 0) break;
      leaveBy = s;
    }
    const base = { onWay: true, header: way, allDry: way.every((w) => w.cm === 0) };

    if (way[0].cm > 0) {
      const dryKinds = kinds.filter((k) => water(route, k, 0).cm === 0);
      const quickest = dryKinds.sort((a, b) => eta(route, a, 0) - eta(route, b, 0))[0];
      return {
        ...base,
        kind: 'now',
        step: 0,
        cm: way[0].cm,
        spot: way[0].spot,
        distM: dist(way[0].spot),
        leaveBy: null,
        dryRoute: quickest ? { kind: quickest, minutes: eta(route, quickest, 0) } : null,
        rows: rowsAt(spots, origin, 0, onWay, way[0]),
      };
    }
    if (firstWet > 0) {
      return {
        ...base,
        kind: 'coming',
        step: firstWet,
        cm: way[firstWet].cm,
        spot: way[firstWet].spot,
        distM: dist(way[firstWet].spot),
        leaveBy,
        dryRoute: null,
        rows: rowsAt(spots, origin, firstWet, onWay, way[firstWet]),
      };
    }
    return { ...base, kind: 'dry', step: 0, cm: 0, spot: null, distM: 0, leaveBy, dryRoute: null, rows: [] };
  }

  /* Guest, or no route home: name the nearest street that will flood. */
  const header = steps.map((s) => deepestSpot(spots, s));
  const none = new Set<number>();
  const nearest = (ok: (s: FloodSpot) => boolean): number | null => {
    let pick: number | null = null;
    spots.forEach((s, i) => {
      if (ok(s) && (pick === null || dist(i) < dist(pick))) pick = i;
    });
    return pick;
  };
  const base = { onWay: false, header, leaveBy: null, dryRoute: null, allDry: false };

  const wetNow = nearest((s) => (s.d[0] ?? 0) > 0);
  if (wetNow !== null) {
    return { ...base, kind: 'now', step: 0, cm: spots[wetNow].d[0], spot: wetNow, distM: dist(wetNow), rows: rowsAt(spots, origin, 0, none) };
  }
  const coming = nearest((s) => steps.some((st) => st > 0 && (s.d[st] ?? 0) >= WATER_COMING_CM));
  if (coming !== null) {
    const step = steps.findIndex((st) => st > 0 && (spots[coming].d[st] ?? 0) >= WATER_COMING_CM);
    return { ...base, kind: 'coming', step, cm: spots[coming].d[step], spot: coming, distM: dist(coming), rows: rowsAt(spots, origin, step, none) };
  }
  return { ...base, kind: 'dry', step: 0, cm: 0, spot: null, distM: 0, rows: [] };
}
