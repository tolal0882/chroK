import { createContext, useContext } from 'react';
import type { Copy } from '../../i18n';
import type { RouteReport } from '../../lib/routeReports';
import type { RouteRole } from '../../lib/routeService';
import type { Lang, PlaceRecord, Ref, RouteKind, RouteModel } from '../../types';

/** Stable language/formatting context that does not change when the travel mode changes. */
export interface LocaleContextValue {
  lang: Lang;
  copy: Copy;
  resolve: (ref: Ref) => PlaceRecord;
  nameOf: (record: PlaceRecord) => string;
  /** Distance from "home" to a record, formatted for the active language. */
  distance: (record: PlaceRecord) => string;
  /** Where routes start: "Your location", or the example start when location is off. */
  startName: string;
  formatMeters: (meters: number) => string;
  /** Clock time from now; short drops the am/pm. */
  clock: (minutesFromNow: number, short?: boolean) => string;
  homeRev: number;
}

/** What every panel needs to know about the current language and travel mode. */
export interface ViewContextValue extends LocaleContextValue {
  mode: number;
  eta: (route: RouteModel, kind: RouteKind, mode?: number) => number;
  roles: (route: RouteModel, kinds: RouteKind[]) => Map<RouteKind, RouteRole>;
  /** The routes that get a card, given the selected one. */
  /** What people reported along a route. Null when the reports are not loaded. */
  reportFor: (route: RouteModel, kind: RouteKind) => RouteReport | null;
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
