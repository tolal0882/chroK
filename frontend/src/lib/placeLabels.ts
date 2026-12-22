import type { LatLng } from '../types';

export interface PlaceLabel {
  label: string;
  name: string;
  point: LatLng;
}

export type PlaceLabels = Record<string, PlaceLabel>;

const key = 'chrok-place-labels';

export function placeLabelKey(point: LatLng): string {
  return point.map((coordinate) => coordinate.toFixed(5)).join(',');
}

export function readPlaceLabels(): PlaceLabels {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}') as PlaceLabels | null;
    return Object.fromEntries(Object.entries(data ?? {}).filter(([id, place]) =>
      place && typeof place.label === 'string' && typeof place.name === 'string' &&
      Array.isArray(place.point) && place.point.length === 2 && place.point.every(Number.isFinite) &&
      id === placeLabelKey(place.point)));
  } catch {
    return {};
  }
}

export function writePlaceLabels(labels: PlaceLabels): void {
  try {
    localStorage.setItem(key, JSON.stringify(labels));
  } catch {
    // Labels remain available in this tab when storage is blocked.
  }
}
