import type { LatLng, PlaceRecord, Ref, RouteKind, RouteModel } from '../types';
import { distanceMeters, pathLengthKm } from './geometry';

/** What a route card calls a route. */
export type RouteRole = 'shortest' | 'other';

const MODE_MULTIPLIER = [1, 1.3, 1.2, 3.6];

interface RouteServiceOptions {
  home: LatLng;
  resolve: (ref: Ref) => PlaceRecord;
}

export const kmOf = (route: RouteModel, kind: RouteKind): number =>
  kind === 'fast' ? route.fk : kind === 'alt' ? route.ak : route.dk;

/** Names and times the routes the server returns. Never reads the server's flood depths. */
export function createRouteService({ home, resolve }: RouteServiceOptions) {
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

  function roles(route: RouteModel, kinds: RouteKind[]): Map<RouteKind, RouteRole> {
    const shortest = shortestOf(route, kinds);
    return new Map(kinds.map((kind) => [kind, kind === shortest ? 'shortest' : 'other']));
  }

  /** The route chosen until the rider picks a card. */
  const bestKind = (route: RouteModel, kinds: RouteKind[]): RouteKind => shortestOf(route, kinds) ?? 'dry';

  /** The routes that get a card: the third ("alt") only when it is quicker or shorter than both others. */
  function cardKinds(route: RouteModel, mode: number, selected: RouteKind): RouteKind[] {
    const kinds = route.availableKinds?.length ? route.availableKinds : (['dry', 'fast'] as RouteKind[]);
    if (!kinds.includes('alt') || selected === 'alt') return kinds;
    const others = kinds.filter((k) => k !== 'alt');
    if (!others.length) return kinds;
    const altMin = eta(route, 'alt', mode);
    const beats =
      others.every((o) => altMin < eta(route, o, mode)) || others.every((o) => kmOf(route, 'alt') < kmOf(route, o));
    return beats ? kinds : others;
  }

  return { bestKind, buildRoute, cardKinds, eta, roles };
}

export type RouteService = ReturnType<typeof createRouteService>;
