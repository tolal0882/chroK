import type { LatLng } from '../types';

/**
 * The rider's saved Home and Work, kept in localStorage.
 * This is not `HOME` in data/places.ts: that is the start location, and GPS moves it.
 */
export type SavedKind = 'home' | 'work';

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
    if (isPlace(raw.home)) out.home = raw.home;
    if (isPlace(raw.work)) out.work = raw.work;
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
