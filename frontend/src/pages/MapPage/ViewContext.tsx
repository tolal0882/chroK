import { createContext, useContext } from 'react';
import type { Copy } from '../../i18n';
import type { RouteRole } from '../../lib/routeService';
import type { RouteWater } from '../../lib/routeWater';
import type { Lang, PlaceRecord, Ref, RouteKind, RouteModel } from '../../types';

/** Stable language/formatting context that does not change when forecast step or travel mode changes. */
export interface LocaleContextValue {
  lang: Lang;
  copy: Copy;
  resolve: (ref: Ref) => PlaceRecord;
  nameOf: (record: PlaceRecord) => string;
  /** Distance from "home" to a record, formatted for the active language. */
  distance: (record: PlaceRecord) => string;
  formatMeters: (meters: number) => string;
  /** Clock time from now; short drops the am/pm. */
  clock: (minutesFromNow: number, short?: boolean) => string;
  homeRev: number;
  floodRev: number;
}

/** What every panel needs to know about the current language and forecast step. */
export interface ViewContextValue extends LocaleContextValue {
  step: number;
  mode: number;
  eta: (route: RouteModel, kind: RouteKind, mode?: number) => number;
  maxWater: (route: RouteModel, kind: RouteKind) => number;
  /** Water on a route at a step (default: the chosen step); `from` skips the part ridden. */
  water: (route: RouteModel, kind: RouteKind, step?: number, from?: number) => RouteWater;
  roles: (route: RouteModel, kinds: RouteKind[]) => Map<RouteKind, RouteRole>;
  /** The routes that get a card, given the selected one. */
  cardKinds: (route: RouteModel, selected: RouteKind) => RouteKind[];
}

const LocaleContext = createContext<LocaleContextValue | null>(null);
const ViewContext = createContext<ViewContextValue | null>(null);

export const LocaleProvider = LocaleContext.Provider;
export const ViewProvider = ViewContext.Provider;

export function useLocale(): LocaleContextValue {
  const locale = useContext(LocaleContext);
  const view = useContext(ViewContext);
  const value = locale ?? view;
  if (!value) throw new Error('useLocale must be used inside <LocaleProvider> or <ViewProvider>');
  return value;
}

export function useView(): ViewContextValue {
  const value = useContext(ViewContext);
  if (!value) throw new Error('useView must be used inside <ViewProvider>');
  return value;
}
