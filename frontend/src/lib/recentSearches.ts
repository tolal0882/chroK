import type { RemotePlace } from '../services/apiClient';
import { places, shelters, spots } from '../services/floodData';
import type { Ref } from '../types';
import { getPreference, setPreference } from './platform/preferences';

export type SearchPoi = Pick<RemotePlace, 'id' | 'name' | 'name_km' | 'category' | 'subcategory' | 'address' | 'lat' | 'lng'>;
export type RecentSearch = Ref | SearchPoi;

const KEY = 'recent-searches';
const LIMIT = 30;
const RECORDS = { p: places, h: shelters, s: spots };

function isRecentSearch(value: unknown): value is RecentSearch {
  if (!value || typeof value !== 'object') return false;
  if ('kind' in value) {
    const { kind, i } = value as Partial<Ref>;
    return (kind === 'p' || kind === 'h' || kind === 's') && typeof i === 'number'
      && Number.isInteger(i) && i >= 0 && i < RECORDS[kind].length;
  }
  const { id, name, name_km, category, subcategory, address, lat, lng } = value as Partial<SearchPoi>;
  return Number.isFinite(id) && Number.isFinite(lat) && Number.isFinite(lng)
    && [name, name_km, category, subcategory, address].every((field) => typeof field === 'string');
}

export function recentSearchKey(entry: RecentSearch): string {
  return 'kind' in entry ? `${entry.kind}-${entry.i}` : `poi-${entry.id}`;
}

export function readRecentSearches(): RecentSearch[] {
  try {
    const stored: unknown = JSON.parse(getPreference(KEY, '[]'));
    return Array.isArray(stored) ? stored.filter(isRecentSearch).slice(0, LIMIT) : [];
  } catch {
    return [];
  }
}

export function rememberRecentSearch(history: RecentSearch[], entry: RecentSearch): RecentSearch[] {
  const key = recentSearchKey(entry);
  const next = [entry, ...history.filter((recent) => recentSearchKey(recent) !== key)].slice(0, LIMIT);
  setPreference(KEY, JSON.stringify(next));
  return next;
}
