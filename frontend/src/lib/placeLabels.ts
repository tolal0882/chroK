import type { IconName } from '../components/icons';
import type { LatLng } from '../types';

export const PLACE_LABEL_ICONS = {
  home: 'home', school: 'school', university: 'university', work: 'work', shop: 'market',
} satisfies Record<string, IconName>;
export type PlaceLabelType = keyof typeof PLACE_LABEL_ICONS | 'other';

export function placeLabelIcon(type: PlaceLabelType): IconName | undefined {
  return type === 'other' ? undefined : PLACE_LABEL_ICONS[type];
}

export interface PlaceLabel {
  label: string;
  name: string;
  type: PlaceLabelType;
  customType?: string | null;
  point: LatLng;
}

export type PlaceLabelDetails = Pick<PlaceLabel, 'label' | 'type' | 'customType'>;

export type PlaceLabels = Record<string, PlaceLabel>;

const key = 'chrok-place-labels';

export function placeLabelKey(point: LatLng): string {
  return point.map((coordinate) => coordinate.toFixed(5)).join(',');
}

export function readPlaceLabels(): PlaceLabels {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}') as PlaceLabels | null;
    const labels: PlaceLabels = {};
    for (const [id, place] of Object.entries(data ?? {})) {
      if (!place || typeof place.label !== 'string' || typeof place.name !== 'string' ||
        !Array.isArray(place.point) || place.point.length !== 2 || !place.point.every(Number.isFinite) ||
        id !== placeLabelKey(place.point)) continue;
      const legacyType = place.label.toLowerCase();
      const type = place.type === 'other' || Object.hasOwn(PLACE_LABEL_ICONS, place.type) ? place.type :
        Object.hasOwn(PLACE_LABEL_ICONS, legacyType) ? legacyType as PlaceLabelType : 'other';
      const customType = type === 'other' && typeof place.customType === 'string' ? place.customType : null;
      labels[id] = { ...place, type, customType };
    }
    return labels;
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
