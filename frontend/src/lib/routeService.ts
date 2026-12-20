import type { LatLng, PlaceRecord, Ref, RouteKind, RouteModel, RouteSet, FloodSpot } from '../types';
import { distanceMeters, distanceToPathMeters, pathLengthKm } from './geometry';
import { mapWaterOnRoute, type RouteWater } from './routeWater';

/** What a route card calls a route. */
export type RouteRole = 'dry' | 'leastWater' | 'shortest' | 'other';

const MODE_MULTIPLIER = [1, 1.3, 1.2, 3.6];
const FLOOD_HIT_RADIUS_M = 260;

interface RouteServiceOptions {
  home: LatLng;
  routes: Record<string, RouteSet>;
  floodSpots: FloodSpot[];
  resolve: (ref: Ref) => PlaceRecord;
}

/**
 * Builds the fast and dry route for a destination from the bundled
 * street-following geometry, and scores them against the flood forecast.
 * A backend can later replace the bundled `routes` with live results.
 */
export function createRouteService({ home, floodSpots, resolve }: RouteServiceOptions) {
  function buildRoute(reference: Ref): RouteModel {
    const target = resolve(reference).p;
    const origin: LatLng = [home[0], home[1]];
    const dest: LatLng = [target[0], target[1]];
    const fallbackPath: LatLng[] =
      distanceMeters(origin, dest) < 5 ? [origin, [origin[0] + 0.0001, origin[1]]] : [origin, dest];
    const fast = fallbackPath.map((p) => [...p] as LatLng);
    const dry = fallbackPath.map((p) => [...p] as LatLng);
    const alt = fallbackPath.map((p) => [...p] as LatLng);
    return {
      fast,
      dry,
      alt,
      availableKinds: ['dry'],
      fk: pathLengthKm(fast),
      dk: pathLengthKm(dry),
      ak: pathLengthKm(alt),
    };
  }

  function eta(route: RouteModel, kind: RouteKind, step: number, mode: number): number {
    const liveEta =
      kind === 'dry' ? route.etaD : kind === 'fast' ? route.etaF : route.etaA;
    if (typeof liveEta === 'number') {
      if (route.etaStep === undefined || route.etaStep === step) {
        if (route.etaMode === undefined || route.etaMode === mode) return liveEta;
        const baseMult = MODE_MULTIPLIER[route.etaMode] || 1;
        const targetMult = MODE_MULTIPLIER[mode] || 1;
        return Math.max(1, Math.round((liveEta * targetMult) / baseMult));
      }
    }
    /* No live ETA for this step yet: slow down by the water the map shows on the route. */
    const flooded = maxWater(route, kind, step);
    const distance = kind === 'fast' ? route.fk : kind === 'alt' ? route.ak : route.dk;
    return Math.max(2, Math.round((distance * 2.7 + 2 + flooded * 0.32) * MODE_MULTIPLIER[mode]));
  }

  const pathOfKind = (route: RouteModel, kind: RouteKind) => (kind === 'fast' ? route.fast : kind === 'alt' ? route.alt : route.dry);

  /** The backend's depth for this route, only when it was computed for this step. */
  const backendWater = (route: RouteModel, kind: RouteKind, step: number): number | undefined => {
    if (route.etaStep !== undefined && route.etaStep !== step) return undefined;
    const value = kind === 'dry' ? route.waterD : kind === 'fast' ? route.waterF : route.waterA;
    return typeof value === 'number' ? value : undefined;
  };

  /** Before the flood images are read: the hotspots within reach of the real path. */
  const spotWater = (path: LatLng[], step: number): RouteWater => {
    let cm = 0;
    let spot: number | null = null;
    for (let i = 0; i < floodSpots.length; i++) {
      const depth = floodSpots[i].d[step] ?? 0;
      if (depth > cm && distanceToPathMeters(floodSpots[i].p, path) < FLOOD_HIT_RADIUS_M) {
        cm = depth;
        spot = i;
      }
    }
    return { cm, spot };
  };

  /**
   * The one answer to "how much water is on this route at this step".
   * Agrees with the water the map draws; when the backend reports deeper water
   * for the same step, the deeper value wins. `from` (0..1) skips the part ridden.
   */
  function water(route: RouteModel, kind: RouteKind, step: number, from = 0): RouteWater {
    const path = pathOfKind(route, kind);
    const onMap = mapWaterOnRoute(path, step, floodSpots, from) ?? spotWater(path, step);
    const backend = from > 0 ? undefined : backendWater(route, kind, step);
    if (backend !== undefined && backend > onMap.cm) return { cm: backend, spot: onMap.spot };
    return onMap;
  }

  function maxWater(route: RouteModel, kind: RouteKind, step: number): number {
    return water(route, kind, step).cm;
  }

  /**
   * Names each route from its facts, so the map, cards and Start button agree:
   * the route with the least water is "Plov Chrok" (only when it touches no water)
   * or "Least water"; "Shortest" only goes to the route with the fewest km.
   */
  function roles(route: RouteModel, kinds: RouteKind[], step: number): Map<RouteKind, RouteRole> {
    const facts = kinds.map((kind) => ({
      kind,
      cm: maxWater(route, kind, step),
      km: kind === 'fast' ? route.fk : kind === 'alt' ? route.ak : route.dk,
    }));
    const out = new Map<RouteKind, RouteRole>();
    if (!facts.length) return out;
    const best = [...facts].sort((a, b) => a.cm - b.cm || a.km - b.km)[0];
    out.set(best.kind, best.cm <= 0 ? 'dry' : 'leastWater');
    const rest = facts.filter((f) => f.kind !== best.kind);
    const minKm = Math.min(...facts.map((f) => f.km));
    const shortest = rest.find((f) => f.km === minKm && f.km < best.km);
    rest.forEach((f) => out.set(f.kind, f === shortest ? 'shortest' : 'other'));
    return out;
  }

  /** The routes that get a card: the third ("alt") only when it is quicker, drier or shorter than both others. */
  function cardKinds(route: RouteModel, step: number, mode: number, selected: RouteKind): RouteKind[] {
    const kinds = route.availableKinds?.length ? route.availableKinds : (['dry', 'fast'] as RouteKind[]);
    if (!kinds.includes('alt') || selected === 'alt') return kinds;
    const others = kinds.filter((k) => k !== 'alt');
    if (!others.length) return kinds;
    const km = (k: RouteKind) => (k === 'fast' ? route.fk : k === 'alt' ? route.ak : route.dk);
    const altMin = eta(route, 'alt', step, mode);
    const altCm = maxWater(route, 'alt', step);
    const beats =
      others.every((o) => altMin < eta(route, o, step, mode)) ||
      others.every((o) => altCm < maxWater(route, o, step)) ||
      others.every((o) => km('alt') < km(o));
    return beats ? kinds : others;
  }

  return { buildRoute, eta, water, maxWater, roles, cardKinds };
}

export type RouteService = ReturnType<typeof createRouteService>;
