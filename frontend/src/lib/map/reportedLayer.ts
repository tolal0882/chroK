import type { ExpressionSpecification, GeoJSONSource, LineLayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { LatLng } from '../../types';
import { DEPTH_COLORS, metersToStreet, type Reports } from '../reportedStreets';
import { labelAnchorId } from './anchor';
import { emptyFeatureCollection, type ThemeName } from './constants';

const SOURCE = 'chrok-reported';
export const REPORTED_EDGE = 'chrok-reported-edge';
const LINE = 'chrok-reported-line';
const DASH = 'chrok-reported-dash';
const LAYERS = [REPORTED_EDGE, LINE, DASH];

/** While a route is drawn the streets are this much wider, so their colour shows on both sides of the route line. */
const UNDER_ROUTE_PX = 13;

const DASHES = [0.9, 1.9];

/** Half of a 44 px tap area. */
const TAP_PX = 22;

const width = (extra: number): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], 11, 4 + extra, 14, 7 + extra, 17, 12 + extra];

const color: ExpressionSpecification = [
  'match', ['get', 'depth'],
  'ankle', DEPTH_COLORS.ankle, 'hub', DEPTH_COLORS.hub, 'exhaust', DEPTH_COLORS.exhaust, 'knee', DEPTH_COLORS.knee,
  DEPTH_COLORS.unknown,
];

const unknown: ExpressionSpecification = ['==', ['get', 'depth'], 'unknown'];

/** Reported streets: above the roads, under the labels, deeper ones on top. */
export function ensureReportedLayers(map: MapLibreMap, theme: ThemeName): void {
  if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: 'geojson', data: emptyFeatureCollection() });
  if (map.getLayer(REPORTED_EDGE)) return;
  const before = labelAnchorId(map);
  const layout: LineLayerSpecification['layout'] = { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'level'] };
  map.addLayer(
    /* The light edge keeps the darkest blue visible on the night map. */
    { id: REPORTED_EDGE, type: 'line', source: SOURCE, layout, paint: { 'line-color': theme === 'dark' ? '#DCE7F7' : '#FFFFFF', 'line-width': width(3) } },
    before,
  );
  map.addLayer(
    { id: LINE, type: 'line', source: SOURCE, filter: ['!', unknown], layout, paint: { 'line-color': color, 'line-width': width(0) } },
    before,
  );
  map.addLayer(
    { id: DASH, type: 'line', source: SOURCE, filter: unknown, layout, paint: { 'line-color': color, 'line-width': width(0), 'line-dasharray': DASHES } },
    before,
  );
}

const drawn = new WeakMap<GeoJSONSource, Reports>();
const widened = new WeakMap<GeoJSONSource, boolean>();

export function updateReported(map: MapLibreMap, reports: Reports, show: boolean, routeOn: boolean): void {
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
  if (!source) return;
  if (reports.status === 'ok' && drawn.get(source) !== reports) {
    source.setData(reports.data);
    drawn.set(source, reports);
  }
  if (Boolean(widened.get(source)) !== routeOn) {
    const extra = routeOn ? UNDER_ROUTE_PX : 0;
    map.setPaintProperty(REPORTED_EDGE, 'line-width', width(extra + 3));
    map.setPaintProperty(LINE, 'line-width', width(extra));
    map.setPaintProperty(DASH, 'line-width', width(extra));
    map.setPaintProperty(DASH, 'line-dasharray', routeOn ? [0.3, 1.6] : DASHES);
    widened.set(source, routeOn);
  }
  for (const id of LAYERS) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
}

/** The reported street under a tap, or null. Close to more than one: the nearest. */
export function reportedAt(map: MapLibreMap, at: { x: number; y: number }, latLng: LatLng, reports: Reports): number | null {
  if (reports.status !== 'ok' || !map.getLayer(REPORTED_EDGE)) return null;
  const hits = map.queryRenderedFeatures(
    [[at.x - TAP_PX, at.y - TAP_PX], [at.x + TAP_PX, at.y + TAP_PX]],
    { layers: [REPORTED_EDGE] },
  );
  const indexes = [...new Set(hits.map((hit) => Number(hit.properties.index)))];
  indexes.sort((a, b) => metersToStreet(latLng, reports.streets[a]) - metersToStreet(latLng, reports.streets[b]));
  return indexes[0] ?? null;
}
