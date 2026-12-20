import { mapWaterOnRoute } from './routeWater';
import type { RouteService } from './routeService';
import type { FloodSpot, RouteKind, RouteModel } from '../types';

/** The routes for one leave time, as loaded from the route planner. */
export type LeaveSlot = { status: 'loading' } | { status: 'fail' } | { status: 'ok'; route: RouteModel };

/** What "When to leave" shows for one leave time. */
export type LeaveOption =
  | { status: 'loading' }
  | { status: 'fail' }
  | {
      status: 'ok';
      route: RouteModel;
      kind: RouteKind;
      minutes: number;
      /** Deepest water on the picked route; 0 means the map shows none. */
      cm: number;
      spot: number | null;
      /** The picked route is the Plov Chrok detour, chosen over a shorter wet one. */
      plov: boolean;
    };

/**
 * Takes the fastest route with no water. If every route has water, takes the one with the least,
 * then the fastest. Water is what the map draws on each route (mapWaterOnRoute); the backend's
 * max_water_cm only counts when it is deeper. Returns loading while the flood images are not read yet,
 * so the screen never says "dry" before it knows.
 */
export function bestLeaveOption(slot: LeaveSlot, step: number, mode: number, spots: FloodSpot[], routes: RouteService): LeaveOption {
  if (slot.status !== 'ok') return slot;
  const { route } = slot;
  const kinds = route.availableKinds.filter((k) => route[k] && route[k].length >= 2);
  if (!kinds.length) return { status: 'fail' };
  const all: { kind: RouteKind; cm: number; spot: number | null; minutes: number }[] = [];
  for (const kind of kinds) {
    const onMap = mapWaterOnRoute(route[kind], step, spots);
    if (!onMap) return { status: 'loading' };
    const backend = (kind === 'dry' ? route.waterD : kind === 'fast' ? route.waterF : route.waterA) ?? 0;
    all.push({ kind, cm: Math.max(onMap.cm, backend), spot: onMap.spot, minutes: routes.eta(route, kind, step, mode) });
  }
  const dry = all.filter((r) => r.cm === 0).sort((a, b) => a.minutes - b.minutes);
  const pick = dry[0] ?? [...all].sort((a, b) => a.cm - b.cm || a.minutes - b.minutes)[0];
  const quickest = [...all].sort((a, b) => a.minutes - b.minutes)[0];
  return { status: 'ok', route, ...pick, plov: pick.cm === 0 && pick.kind === 'dry' && quickest.kind !== 'dry' };
}
