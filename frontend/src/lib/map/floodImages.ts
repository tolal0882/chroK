import type { ImageSource, Map as MapLibreMap } from 'maplibre-gl';
import type { FloodSpot } from '../../types';
import type { ThemeName } from './constants';
import { FLOOD_IMAGE_SETS } from './floodImageSets';

/**
 * Street-level flood images for the flood hotspots.
 *
 * Each image is a pre-rendered water-depth layer, one per timeline step, made by
 * prototypes/lowground-fill (elevation + OpenStreetMap roads and buildings):
 * water runs along streets, buildings stay dry, deeper water is stronger.
 * Neighbouring hotspots share one grid, so their water joins without overlapping.
 * Day and night versions use different colours so the water reads on both maps.
 * For these hotspots the drawn corridor shapes in floodLayer.ts are skipped.
 * The list itself is generated into floodImageSets.ts.
 */
export interface FloodImageSet {
  spotName: string;
  folder: string;
  /** Corners: top-left, top-right, bottom-right, bottom-left as [lng, lat]. */
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
}

const IMAGE_SETS = FLOOD_IMAGE_SETS;

const sourceId = (set: FloodImageSet) => `chrok-flood-img-${set.folder.split('/').pop()}`;

function imageUrl(set: FloodImageSet, theme: ThemeName, step: number): string {
  const file = `${import.meta.env.BASE_URL}${set.folder}/${theme === 'dark' ? 'night' : 'day'}-${step}.webp`;
  return new URL(file, window.location.href).href;
}

export function hasFloodImage(spot: FloodSpot): boolean {
  return IMAGE_SETS.some((set) => set.spotName === spot.n);
}

interface ImageLayerState {
  theme: ThemeName;
  beforeId?: string;
  url: Record<string, string>;
  visible: Record<string, boolean>;
}

const stateByMap = new WeakMap<MapLibreMap, ImageLayerState>();

/** Record the style and layer order. Dry hotspots do not need an image source. */
export function ensureFloodImageLayers(map: MapLibreMap, theme: ThemeName, beforeId?: string): void {
  stateByMap.set(map, { theme, beforeId, url: {}, visible: {} });
}

function addFloodImage(map: MapLibreMap, state: ImageLayerState, set: FloodImageSet, id: string, url: string): void {
  map.addSource(id, { type: 'image', url, coordinates: set.coordinates });
  map.addLayer(
    {
      id,
      type: 'raster',
      source: id,
      paint: { 'raster-opacity': 0.92, 'raster-fade-duration': 0, 'raster-resampling': 'linear' },
    },
    state.beforeId && map.getLayer(state.beforeId) ? state.beforeId : undefined,
  );
  state.url[id] = url;
  state.visible[id] = true;
}

const preloaded = new Map<string, Promise<void>>();

/**
 * Loads the water images for a step before it is shown, so Play does not blink.
 * Resolves when every image for that step is decoded (or failed). Only the loading order changes.
 */
export function preloadFloodImages(map: MapLibreMap, spots: FloodSpot[], step: number): Promise<void> {
  const state = stateByMap.get(map);
  if (!state) return Promise.resolve();
  const jobs = IMAGE_SETS.filter((set) => {
    const spot = spots.find((s) => s.n === set.spotName);
    return Boolean(spot && (spot.d[step] ?? 0) > 0);
  }).map((set) => {
    const url = imageUrl(set, state.theme, step);
    let job = preloaded.get(url);
    if (!job) {
      const img = new Image();
      img.src = url;
      job = img.decode().catch(() => undefined);
      preloaded.set(url, job);
    }
    return job;
  });
  return Promise.all(jobs).then(() => undefined);
}

/** Shows each hotspot's image for the current step, or hides it when the spot is dry or flood is off. */
export function updateFloodImages(map: MapLibreMap, show: boolean, spots: FloodSpot[], step: number): void {
  const state = stateByMap.get(map);
  if (!state) return;
  for (const set of IMAGE_SETS) {
    const id = sourceId(set);
    const source = map.getSource(id) as ImageSource | undefined;
    const spot = spots.find((s) => s.n === set.spotName);
    const visible = show && Boolean(spot && (spot.d[step] ?? 0) > 0);
    if (!source) {
      if (visible) addFloodImage(map, state, set, id, imageUrl(set, state.theme, step));
      continue;
    }
    if (visible) {
      const url = imageUrl(set, state.theme, step);
      if (state.url[id] !== url) {
        source.updateImage({ url, coordinates: set.coordinates });
        state.url[id] = url;
      }
    }
    if (state.visible[id] !== visible) {
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
      state.visible[id] = visible;
    }
  }
}
