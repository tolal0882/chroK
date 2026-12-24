import { KEEP_MS, type LiveSpot } from './liveReports';
import type { LatLng, RouteKind } from '../types';
import { distanceMeters } from './geometry';
import type { ReportedStreet } from './reportedStreets';

/** How close the route must run to a reported line, how parallel, and for how long. */
const NEAR_M = 20;
const ANGLE_DEG = 30;
const MIN_M = 40;
/** The route is checked in pieces of this length. */
const STEP_M = 5;

/** Local metres around Phnom Penh, the same scale as `distanceMeters`. */
const toXY = ([lat, lng]: LatLng): [number, number] => [lng * 109080, lat * 110600];

export interface StreetUse {
  street: ReportedStreet;
  meters: number;
}

/**
 * The reported streets a route really rides on, and the metres on each.
 * A street that is only crossed at a junction does not count.
 */
export function streetsOnRoute(path: LatLng[], streets: ReportedStreet[]): StreetUse[] {
  const minCos = Math.cos((ANGLE_DEG * Math.PI) / 180);
  /* Small pieces of the route: middle point, direction, length. */
  const pieces: { x: number; y: number; ux: number; uy: number; length: number }[] = [];
  for (let i = 1; i < path.length; i += 1) {
    const meters = distanceMeters(path[i - 1], path[i]);
    if (meters < 0.01) continue;
    const [ax, ay] = toXY(path[i - 1]);
    const [bx, by] = toXY(path[i]);
    const count = Math.ceil(meters / STEP_M);
    for (let n = 0; n < count; n += 1) {
      const at = (n + 0.5) / count;
      pieces.push({ x: ax + (bx - ax) * at, y: ay + (by - ay) * at, ux: (bx - ax) / meters, uy: (by - ay) / meters, length: meters / count });
    }
  }

  return streets.flatMap((street) => {
    const lines = street.parts.flatMap((part) =>
      part.slice(1).flatMap((point, i) => {
        const [ax, ay] = toXY(part[i]);
        const [bx, by] = toXY(point);
        const length = Math.hypot(bx - ax, by - ay);
        return length < 0.01 ? [] : [{ ax, ay, ux: (bx - ax) / length, uy: (by - ay) / length, length }];
      }),
    );
    const follows = (piece: (typeof pieces)[number]): boolean =>
      lines.some(({ ax, ay, ux, uy, length }) => {
        /* Either way along the street is the same street. */
        if (Math.abs(piece.ux * ux + piece.uy * uy) < minCos) return false;
        const along = Math.max(0, Math.min(length, (piece.x - ax) * ux + (piece.y - ay) * uy));
        return Math.hypot(piece.x - ax - along * ux, piece.y - ay - along * uy) <= NEAR_M;
      });
    /* Only a stretch of 40 m or more counts, so several short touches do not add up to a ride. */
    let meters = 0;
    let stretch = 0;
    for (const piece of pieces) {
      if (follows(piece)) {
        stretch += piece.length;
      } else {
        if (stretch >= MIN_M) meters += stretch;
        stretch = 0;
      }
    }
    if (stretch >= MIN_M) meters += stretch;
    return meters ? [{ street, meters: Math.round(meters) }] : [];
  });
}

/** Fewer metres on reported streets than the shortest route, by at least this much, earns the name Plov Chrok. */
const PLOV_CHROK_LESS_M = 100;

/** One street can have more than one report, so names are compared, not lines. */
const namesOf = (uses: StreetUse[]): string[] => [...new Set(uses.map((use) => use.street.street))];

export interface RouteReport {
  /** Reported streets this route rides on, longest first. */
  uses: StreetUse[];
  /** Metres of this route on reported streets. */
  meters: number;
  /** Names of the reported streets the shortest route rides on and this one does not. */
  avoids: string[];
  nearbyLive: LiveSpot[];
}

/** Compares the routes by what people reported. `plovChrok` is null when they are all about the same. */
export function compareRoutes(
  routes: { kind: RouteKind; path: LatLng[]; km: number }[],
  streets: ReportedStreet[],
  spots: LiveSpot[] = [],
  now = Date.now(),
): { reports: Map<RouteKind, RouteReport>; plovChrok: RouteKind | null } {
  const measured = routes.map((route) => {
    const uses = streetsOnRoute(route.path, streets).sort((a, b) => b.meters - a.meters);
    const nearbyLive = spots.filter((spot) => {
      if (spot.lastReport > now || now - spot.lastReport >= KEEP_MS) return false;
      const [x, y] = toXY(spot.at);
      return route.path.slice(1).some((end, i) => {
        const [ax, ay] = toXY(route.path[i]);
        const [bx, by] = toXY(end);
        const dx = bx - ax;
        const dy = by - ay;
        const squaredLength = dx * dx + dy * dy;
        if (!squaredLength) return false;
        const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / squaredLength));
        return Math.hypot(x - ax - f * dx, y - ay - f * dy) <= NEAR_M;
      });
    });
    const blocked = nearbyLive.filter((spot) => spot.blocked && spot.riders >= 2 && !spot.mixed).length;
    return { ...route, uses, nearbyLive, blocked, meters: uses.reduce((sum, use) => sum + use.meters, 0) };
  });
  const shortest = [...measured].sort((a, b) => a.km - b.km)[0];
  const reports = new Map(
    measured.map(({ kind, uses, meters, nearbyLive }) => [
      kind,
      { uses, meters, nearbyLive, avoids: namesOf(shortest.uses).filter((name) => !namesOf(uses).includes(name)) },
    ]),
  );
  const best = measured
    .filter(({ blocked, meters }) => blocked < shortest.blocked ||
      (blocked === shortest.blocked && shortest.meters - meters >= PLOV_CHROK_LESS_M))
    .sort((a, b) => a.blocked - b.blocked || a.meters - b.meters || a.km - b.km)[0];
  return { reports, plovChrok: best?.kind ?? null };
}
