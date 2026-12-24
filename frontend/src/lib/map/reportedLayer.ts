import type { ExpressionSpecification, GeoJSONSource, LineLayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { LatLng } from '../../types';
import { DEPTH_COLORS, metersToStreet, type Reports } from '../reportedStreets';
import { labelAnchorId } from './anchor';
import { emptyFeatureCollection } from './constants';

const SOURCE = 'chrok-reported';
export const REPORTED_LINE = 'chrok-reported-line';

/** Half of a 44 px tap area, independent of the drawn road stroke. */
const TAP_PX = 22;

const width: ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'], 11, 1.5, 14, 3, 17, 4.5, 20, 7,
];

const color: ExpressionSpecification = [
  'match', ['get', 'depth'],
  'ankle', DEPTH_COLORS.ankle, 'hub', DEPTH_COLORS.hub, 'exhaust', DEPTH_COLORS.exhaust, 'knee', DEPTH_COLORS.knee,
  DEPTH_COLORS.unknown,
];

/** Reported streets: continuous strokes above the roads and under the labels. */
export function ensureReportedLayers(map: MapLibreMap): void {
  if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: 'geojson', data: emptyFeatureCollection() });
  if (map.getLayer(REPORTED_LINE)) return;
  const layout: LineLayerSpecification['layout'] = { 'line-cap': 'butt', 'line-join': 'round', 'line-sort-key': ['get', 'level'] };
  map.addLayer(
    { id: REPORTED_LINE, type: 'line', source: SOURCE, layout, paint: { 'line-color': color, 'line-width': width } },
    labelAnchorId(map),
  );
}

const drawn = new WeakMap<GeoJSONSource, Reports>();

export function updateReported(map: MapLibreMap, reports: Reports, show: boolean): void {
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
  if (!source) return;
  if (reports.status === 'ok' && drawn.get(source) !== reports) {
    source.setData(reports.data);
    drawn.set(source, reports);
  }
  map.setLayoutProperty(REPORTED_LINE, 'visibility', show ? 'visible' : 'none');
}

/** The reported street under a tap, or null. Close to more than one: the nearest. */
export function reportedAt(map: MapLibreMap, at: { x: number; y: number }, latLng: LatLng, reports: Reports): number | null {
  if (reports.status !== 'ok' || !map.getLayer(REPORTED_LINE)) return null;
  const hits = map.queryRenderedFeatures(
    [[at.x - TAP_PX, at.y - TAP_PX], [at.x + TAP_PX, at.y + TAP_PX]],
    { layers: [REPORTED_LINE] },
  );
  const indexes = [...new Set(hits.map((hit) => Number(hit.properties.index)))];
  indexes.sort((a, b) => metersToStreet(latLng, reports.streets[a]) - metersToStreet(latLng, reports.streets[b]));
  return indexes[0] ?? null;
}
