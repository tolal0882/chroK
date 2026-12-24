import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { DISTRICT_KM } from '../../data/districtNames';
import type { Lang } from '../../types';
import { areaCenter, type AreaFile } from '../areas';
import { labelAnchorId } from './anchor';
import { emptyFeatureCollection, type ThemeName } from './constants';
import { REPORTED_LINE } from './reportedLayer';

const DISTRICTS = 'chrok-districts';
const NAMES = 'chrok-district-names';
const LOST = 'chrok-lost-water';

/** District borders and names, and lost water. Call after the reported streets: both go under them. */
export function ensureAreaLayers(map: MapLibreMap, theme: ThemeName): void {
  for (const id of [DISTRICTS, NAMES, LOST]) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: emptyFeatureCollection() });
  }
  if (map.getLayer(LOST)) return;
  const under = map.getLayer(REPORTED_LINE) ? REPORTED_LINE : labelAnchorId(map);
  const grey = theme === 'dark' ? '#8C99AD' : '#7C8798';
  map.addLayer({ id: LOST, type: 'fill', source: LOST, paint: { 'fill-color': '#E4572E', 'fill-opacity': 0.35 } }, under);
  map.addLayer({ id: DISTRICTS, type: 'line', source: DISTRICTS, paint: { 'line-color': grey, 'line-width': 1.2, 'line-opacity': 0.8 } }, under);
  map.addLayer({
    id: NAMES,
    type: 'symbol',
    source: NAMES,
    maxzoom: 15,
    layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-max-width': 8 },
    paint: { 'text-color': theme === 'dark' ? '#B4C0D2' : '#5B6678', 'text-halo-color': theme === 'dark' ? '#091220' : '#FFFFFF', 'text-halo-width': 1.6 },
  });
}

const drawn = new WeakMap<GeoJSONSource, string>();
const files = new WeakMap<GeoJSON.FeatureCollection, number>();
let nextFile = 1;

function setOnce(map: MapLibreMap, id: string, file: AreaFile, build: (data: GeoJSON.FeatureCollection) => GeoJSON.FeatureCollection, variant = ''): void {
  const source = map.getSource(id) as GeoJSONSource | undefined;
  if (!source || file.status !== 'ok') return;
  if (!files.has(file.data)) files.set(file.data, nextFile++);
  const key = `${files.get(file.data)}${variant}`;
  if (drawn.get(source) === key) return;
  drawn.set(source, key);
  source.setData(build(file.data));
}

interface AreaUpdate {
  districts: AreaFile;
  lostWater: AreaFile;
  showDistricts: boolean;
  showLostWater: boolean;
  lang: Lang;
}

export function updateAreas(map: MapLibreMap, { districts, lostWater, showDistricts, showLostWater, lang }: AreaUpdate): void {
  if (!map.getLayer(LOST)) return;
  setOnce(map, LOST, lostWater, (data) => data);
  setOnce(map, DISTRICTS, districts, (data) => data);
  setOnce(map, NAMES, districts, (data) => ({
    type: 'FeatureCollection',
    features: data.features.map(({ geometry, properties }) => {
      const rings = geometry.type === 'Polygon' ? [geometry.coordinates[0]] : geometry.type === 'MultiPolygon' ? geometry.coordinates.map((part) => part[0]) : [];
      const ring = rings.sort((a, b) => b.length - a.length)[0];
      const name = String(properties?.name ?? '');
      return {
        type: 'Feature',
        properties: { name: lang === 'km' ? (DISTRICT_KM[name] ?? name) : name },
        geometry: { type: 'Point', coordinates: areaCenter(ring) },
      };
    }),
  }), lang);
  const visible = (on: boolean) => (on ? 'visible' : 'none');
  map.setLayoutProperty(DISTRICTS, 'visibility', visible(showDistricts));
  map.setLayoutProperty(NAMES, 'visibility', visible(showDistricts));
  map.setLayoutProperty(LOST, 'visibility', visible(showLostWater));
}

export const lostWaterAt = (map: MapLibreMap, at: { x: number; y: number }): boolean =>
  Boolean(map.getLayer(LOST) && map.queryRenderedFeatures([at.x, at.y], { layers: [LOST] }).length);
