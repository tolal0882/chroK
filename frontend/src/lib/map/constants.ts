export type ThemeName = 'light' | 'dark';

/* OpenFreeMap is keyless: Liberty (light, 3D buildings included) and Dark. */
export const MAP_STYLES: Record<ThemeName, string> = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

export const MAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>';

/* MapLibre order: [lng, lat] — covers Cambodia so real GPS outside central Phnom Penh still pans smoothly */
export const MAP_BOUNDS: [[number, number], [number, number]] = [[102.2, 9.8], [107.7, 14.8]];
/* The middle of the city, far enough out to show several reported streets on a phone. */
const START_CENTER: [number, number] = [104.897, 11.568];
export const HOME_CAMERA = { center: START_CENTER, zoom: 12.6, pitch: 0, bearing: 0 };
export const NAVIGATION_ZOOM = 16.2;

export const emptyFeatureCollection = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });

export function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}
