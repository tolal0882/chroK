import { KEEP_MS, type LiveSpot } from './liveReports';
import type { LatLng, PlaceRecord, Ref, RouteKind, RouteModel } from '../types';
import { distanceMeters, pathLengthKm } from './geometry';
import type { ReportedStreet } from './reportedStreets';
import { compareRoutes, type RouteReport } from './routeReports';

/** What a route card calls a route. */
export type RouteRole = 'plovChrok' | 'shortest' | 'other';

const MODE_MULTIPLIER = [1, 1.3, 1.2, 3.6];

interface RouteServiceOptions {
  home: LatLng;
  resolve: (ref: Ref) => PlaceRecord;
  /** The reported streets, or null while they are not loaded. */
  getStreets: () => ReportedStreet[] | null;
  getLiveSpots?: () => LiveSpot[] | null;
}

export const kmOf = (route: RouteModel, kind: RouteKind): number =>
  kind === 'fast' ? route.fk : kind === 'alt' ? route.ak : route.dk;

/** Names and times the routes the server returns. Never reads the server's flood depths. */
export function createRouteService({ home, resolve, getStreets, getLiveSpots }: RouteServiceOptions) {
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

  function eta(route: RouteModel, kind: RouteKind, mode: number): number {
    const liveEta = kind === 'dry' ? route.etaD : kind === 'fast' ? route.etaF : route.etaA;
    if (typeof liveEta === 'number') {
      if (route.etaMode === undefined || route.etaMode === mode) return liveEta;
      const baseMult = MODE_MULTIPLIER[route.etaMode] || 1;
      const targetMult = MODE_MULTIPLIER[mode] || 1;
      return Math.max(1, Math.round((liveEta * targetMult) / baseMult));
    }
    /* No server time: distance only. */
    return Math.max(2, Math.round((kmOf(route, kind) * 2.7 + 2) * MODE_MULTIPLIER[mode]));
  }

  const shortestOf = (route: RouteModel, kinds: RouteKind[]): RouteKind | undefined =>
    [...kinds].sort((a, b) => kmOf(route, a) - kmOf(route, b))[0];

  type Comparison = ReturnType<typeof compareRoutes>;
  const compared = new WeakMap<RouteModel, { streets: ReportedStreet[] | null; spots: LiveSpot[] | null; expires: number; result: Comparison }>();

  /** What people reported along each route the server returned, or null when the reports are not loaded. */
  function compare(route: RouteModel): Comparison | null {
    const streets = getStreets();
    const spots = getLiveSpots?.() ?? null;
    if ((!streets && !spots) || route.placeholder) return null;
    const now = Date.now();
    const cached = compared.get(route);
    if (cached && cached.streets === streets && cached.spots === spots && now < cached.expires) return cached.result;
    const result = compareRoutes(route.availableKinds.map((kind) => ({ kind, path: route[kind], km: kmOf(route, kind) })), streets ?? [], spots ?? [], now);
    const expires = Math.min(Infinity, ...(spots ?? []).map((spot) => spot.lastReport + KEEP_MS).filter((time) => time > now));
    compared.set(route, { streets, spots, expires, result });
    return result;
  }

  const reportFor = (route: RouteModel, kind: RouteKind): RouteReport | null => compare(route)?.reports.get(kind) ?? null;

  function roles(route: RouteModel, kinds: RouteKind[]): Map<RouteKind, RouteRole> {
    const shortest = shortestOf(route, kinds);
    const plovChrok = compare(route)?.plovChrok;
    return new Map(kinds.map((kind) => [kind, kind === plovChrok ? 'plovChrok' : kind === shortest ? 'shortest' : 'other']));
  }

  /** The route chosen until the rider picks a card. */
  const bestKind = (route: RouteModel, kinds: RouteKind[]): RouteKind => compare(route)?.plovChrok ?? shortestOf(route, kinds) ?? 'dry';

  /** The routes that get a card: the third ("alt") only when it is Plov Chrok, or quicker or shorter than both others. */
  function cardKinds(route: RouteModel, mode: number, selected: RouteKind): RouteKind[] {
    const kinds = route.availableKinds?.length ? route.availableKinds : (['dry', 'fast'] as RouteKind[]);
    if (!kinds.includes('alt') || selected === 'alt' || compare(route)?.plovChrok === 'alt') return kinds;
    const others = kinds.filter((k) => k !== 'alt');
    if (!others.length) return kinds;
    const altMin = eta(route, 'alt', mode);
    const beats =
      others.every((o) => altMin < eta(route, o, mode)) || others.every((o) => kmOf(route, 'alt') < kmOf(route, o));
    return beats ? kinds : others;
  }

  return { bestKind, buildRoute, cardKinds, eta, reportFor, roles };
}

export type RouteService = ReturnType<typeof createRouteService>;
