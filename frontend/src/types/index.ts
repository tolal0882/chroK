/** [latitude, longitude] — the order used by the app's own data. MapLibre wants [lng, lat]. */
export type LatLng = [number, number];

export type Lang = 'en' | 'km';
export type View = 'explore' | 'search' | 'place' | 'dir' | 'nav';
export type RouteKind = 'fast' | 'dry' | 'alt';
export type MapCard = number | 'lostWater' | 'demo' | { live: LatLng };
export type LayerName = 'sim' | 'reported' | 'districts' | 'lostWater' | 'places' | 'shelters' | 'b3d';
export type ShelterType = 'M' | 'P' | 'K';

/** Anything with an English and a Khmer name. */
export interface Named {
  n: string;
  k: string;
  p: LatLng;
}
export interface Place extends Named {
  sub?: string;
}
export interface Shelter extends Named {
  ty: ShelterType;
}
export type PlaceRecord = Place | Shelter;

/** Points at a place ('p') or shelter ('h'). */
export interface Ref {
  kind: 'p' | 'h';
  i: number;
}

export interface RouteSet {
  fast: LatLng[];
  dry: LatLng[];
}

/** Candidate routes (1, 2, or 3 genuinely distinct corridors) for a trip. */
export interface RouteModel extends RouteSet {
  alt: LatLng[];
  availableKinds: RouteKind[];
  fk: number;
  dk: number;
  ak: number;
  /** Travel times from the server (minutes). */
  etaD?: number;
  etaF?: number;
  etaA?: number;
  /** Mode for which the server times were computed. */
  etaMode?: number;
  /** True while the initial live road route is still being fetched (suppresses placeholder map line). */
  placeholder?: boolean;
}

export interface PathData {
  pts: { lat: number; lng: number }[];
  cum: number[];
  total: number;
}

export interface Position {
  lat: number;
  lng: number;
  bear: number;
}

/** Mutable navigation-simulation values that change every frame (kept out of React state). */
export interface NavRuntime {
  path: PathData | null;
  progress: number;
  arrived: boolean;
}

export interface Layout {
  wide: boolean;
  drawerOpen: boolean;
  drawerPx: number;
  sheetPx: number;
  appHeight: number;
  dirTopBottom: number;
}

/** Everything the dashboard UI needs to decide what to show. */
export interface AppState {
  lang: Lang;
  /** Travel mode index: motorbike, car, tuk-tuk, walk. */
  mode: number;
  view: View;
  /** Selected category chip, or -1. */
  cat: number;
  cur: Ref | null;
  sel: RouteKind;
  /** The rider picked a route card; until then the best route is chosen. */
  selPicked: boolean;
  R: RouteModel | null;
  follow: boolean;
  saved: Record<string, boolean>;
  lay: Record<LayerName, boolean>;
  showLay: boolean;
  /** The open map card: a reported street by its index, the lost water note, a live report by its place, the simulated report, or none. */
  card: MapCard | null;
  drawerOpen: boolean;
  query: string;
  /** Search either opens a place detail or chooses a route destination. */
  /** 'home' and 'work' pick a place to save instead of opening it. */
  searchPurpose: 'place' | 'destination' | 'home' | 'work' | 'school';
  /** Destination editing can return to an existing directions view on Back. */
  searchReturn: 'explore' | 'dir';
  /** Directions opened from a place card: Back returns to that card. */
  dirFromPlace: boolean;
}
