import type { LatLng } from '../types';

/**
 * The rider's saved Home, Work, and School, kept in localStorage.
 * This is not `HOME` in data/places.ts: that is the start location, and GPS moves it.
 */
export const SAVED_KINDS = ['home', 'work', 'school'] as const;
export type SavedKind = (typeof SAVED_KINDS)[number];

export interface SavedPlace {
  /** English (or original) name. */
  n: string;
  /** Khmer name, when known. */
  k?: string;
  p: LatLng;
}

export type SavedPlaces = Partial<Record<SavedKind, SavedPlace>>;

const KEY = 'chrok-saved-places';

const isPlace = (v: unknown): v is SavedPlace => {
  const o = v as SavedPlace | null;
  return Boolean(o && typeof o.n === 'string' && Array.isArray(o.p) && o.p.length === 2 && o.p.every(Number.isFinite));
};

export function readSavedPlaces(): SavedPlaces {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, unknown>;
    const out: SavedPlaces = {};
    for (const kind of SAVED_KINDS) if (isPlace(raw[kind])) out[kind] = raw[kind];
    return out;
  } catch {
    return {};
  }
}

export function writeSavedPlaces(places: SavedPlaces): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(places));
  } catch {
    // Saving is optional when storage is blocked; the places last for this visit.
  }
}
