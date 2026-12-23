import type { GeoJSONSource, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { LatLng, RouteKind, RouteModel, View } from '../../types';
import { emptyFeatureCollection } from './constants';

const EMPTY_FC = emptyFeatureCollection();
/** A white edge, day and night, so the blue route stands out from the blue reported streets under it. */
const EDGE = '#FFFFFF';
const ARROW = 'chrok-route-arrow';
const coordCache = new WeakMap<LatLng[], [number, number][]>();
const routeIds = new WeakMap<RouteModel, number>();
const routeStateByMap = new WeakMap<MapLibreMap, { key: string; isEmpty: boolean }>();
let nextRouteId = 1;

function getRouteId(route: RouteModel): number {
  let id = routeIds.get(route);
  if (!id) {
    id = nextRouteId++;
    routeIds.set(route, id);
  }
  return id;
}

function toLngLatCoords(pts: LatLng[]): [number, number][] {
  let cached = coordCache.get(pts);
  if (!cached) {
    cached = pts.map(([lat, lng]) => [lng, lat]);
    coordCache.set(pts, cached);
  }
  return cached;
}

const lineLayer = (id: string, source: string, role: string): LayerSpecification => ({
  id,
  type: 'line',
  source,
  filter: ['==', ['get', 'role'], role],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: {
    'line-color': ['get', 'color'],
    'line-width': ['get', 'width'],
    'line-opacity': 1,
  },
});

let activeAnimFrame = 0;
let lastActiveKey = '';

export function cancelRouteAnimation(): void {
  if (activeAnimFrame) {
    cancelAnimationFrame(activeAnimFrame);
    activeAnimFrame = 0;
  }
  lastActiveKey = '';
}

function animateActiveRouteIn(map: MapLibreMap): void {
  if (activeAnimFrame) {
    cancelAnimationFrame(activeAnimFrame);
    activeAnimFrame = 0;
  }
  const reduced = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const hidden = typeof document !== 'undefined' && document.hidden;
  if (reduced || hidden) {
    try {
      if (map.getLayer('chrok-route-line')) map.setPaintProperty('chrok-route-line', 'line-opacity', 1);
      if (map.getLayer('chrok-route-halo')) map.setPaintProperty('chrok-route-halo', 'line-opacity', 0.95);
    } catch {
      /* ignore */
    }
    return;
  }
  const duration = 300;
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    // Cubic ease-out
    const eased = 1 - Math.pow(1 - t, 3);
    const lineOpacity = 0.28 + 0.72 * eased;
    const haloOpacity = 0.25 + 0.70 * eased;
    try {
      if (map.getLayer('chrok-route-line')) map.setPaintProperty('chrok-route-line', 'line-opacity', lineOpacity);
      if (map.getLayer('chrok-route-halo')) map.setPaintProperty('chrok-route-halo', 'line-opacity', haloOpacity);
    } catch {
      activeAnimFrame = 0;
      return;
    }
    if (t < 1 && !(typeof document !== 'undefined' && document.hidden)) {
      activeAnimFrame = requestAnimationFrame(step);
    } else {
      if (t < 1) {
        try {
          if (map.getLayer('chrok-route-line')) map.setPaintProperty('chrok-route-line', 'line-opacity', 1);
          if (map.getLayer('chrok-route-halo')) map.setPaintProperty('chrok-route-halo', 'line-opacity', 0.95);
        } catch {
          /* ignore */
        }
      }
      activeAnimFrame = 0;
    }
  };
  activeAnimFrame = requestAnimationFrame(step);
}

export function ensureRouteLayers(map: MapLibreMap): void {
  const hadAlt = Boolean(map.getSource('chrok-routes-alt'));
  const hadMain = Boolean(map.getSource('chrok-routes'));
  if (!hadAlt) map.addSource('chrok-routes-alt', { type: 'geojson', data: EMPTY_FC });
  if (!hadMain) map.addSource('chrok-routes', { type: 'geojson', data: EMPTY_FC });
  if (!hadAlt || !hadMain) {
    routeStateByMap.set(map, { key: '', isEmpty: true });
  }
  if (!map.getLayer('chrok-route-alt-halo')) {
    map.addLayer(lineLayer('chrok-route-alt-halo', 'chrok-routes-alt', 'halo'));
    map.setPaintProperty('chrok-route-alt-halo', 'line-opacity', 0.68);
  }
  if (!map.getLayer('chrok-route-alt-line')) {
    map.addLayer(lineLayer('chrok-route-alt-line', 'chrok-routes-alt', 'line'));
    map.setPaintProperty('chrok-route-alt-line', 'line-opacity', 0.66);
  }
  if (!map.getLayer('chrok-route-halo')) {
    map.addLayer(lineLayer('chrok-route-halo', 'chrok-routes', 'halo'));
    map.setPaintProperty('chrok-route-halo', 'line-opacity', 0.95);
  }
  if (!map.getLayer('chrok-route-line')) {
    map.addLayer(lineLayer('chrok-route-line', 'chrok-routes', 'line'));
    map.setPaintProperty('chrok-route-line', 'line-opacity', 1);
  }
  if (!map.hasImage(ARROW)) {
    const image = arrowImage();
    if (image) map.addImage(ARROW, image, { pixelRatio: 2 });
  }
  if (!map.getLayer('chrok-route-arrows')) {
    map.addLayer({
      id: 'chrok-route-arrows',
      type: 'symbol',
      source: 'chrok-routes',
      filter: ['==', ['get', 'role'], 'line'],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 56,
        'icon-image': ARROW,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-rotation-alignment': 'map',
      },
    });
  }
}

/** A white arrow head that points along the route. */
function arrowImage(): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.strokeStyle = EDGE;
  pen.lineWidth = 4;
  pen.lineCap = pen.lineJoin = 'round';
  pen.beginPath();
  pen.moveTo(9, 6);
  pen.lineTo(15, 12);
  pen.lineTo(9, 18);
  pen.stroke();
  return pen.getImageData(0, 0, 24, 24);
}

interface RouteUpdate {
  routesOn: boolean;
  route: RouteModel | null;
  view: View;
  selected: RouteKind;
  colors: { brand: string; alt: string };
  /** In directions: only the routes that have a card. */
  kinds?: RouteKind[];
}

/** Selected route uses a single distinct blue color (#0063fc) with a smooth 60fps cross-fade when switching routes. */
export function updateRoutes(map: MapLibreMap, { routesOn, route, view, selected, colors, kinds: carded }: RouteUpdate): void {
  const activeSrc = map.getSource('chrok-routes') as GeoJSONSource | undefined;
  const altSrc = map.getSource('chrok-routes-alt') as GeoJSONSource | undefined;
  if (!activeSrc || !altSrc) return;

  let state = routeStateByMap.get(map);
  if (!state) {
    state = { key: '', isEmpty: false };
    routeStateByMap.set(map, state);
  }

  if (routesOn && route && !route.placeholder) {
    const available = route.availableKinds?.length ? route.availableKinds : (['dry', 'fast'] as RouteKind[]);
    const kinds: RouteKind[] = view === 'dir' ? (carded ?? available) : [selected];
    const stateKey = `${getRouteId(route)}|${view}|${selected}|${colors.brand}|${colors.alt}|${kinds.join(',')}`;
    if (!state.isEmpty && state.key === stateKey) return;

    const activeFeatures: GeoJSON.Feature[] = [];
    const altFeatures: GeoJSON.Feature[] = [];

    for (let i = 0; i < kinds.length; i += 1) {
      const kind = kinds[i];
      const pts = route[kind];
      if (!pts || pts.length < 2) continue;
      const active = kind === selected;
      const coordinates = toLngLatCoords(pts);
      const target = active ? activeFeatures : altFeatures;
      target.push({
        type: 'Feature',
        properties: { role: 'halo', color: EDGE, width: active ? 12.5 : 8.0 },
        geometry: { type: 'LineString', coordinates },
      });
      target.push({
        type: 'Feature',
        properties: { role: 'line', color: active ? colors.brand : colors.alt, width: active ? 6.5 : 4.2 },
        geometry: { type: 'LineString', coordinates },
      });
    }

    const activePts = route[selected];
    const nextKey = `${selected}:${activePts?.length ?? 0}:${activePts?.[1]?.[0]?.toFixed(4) ?? ''}`;
    activeSrc.setData({ type: 'FeatureCollection', features: activeFeatures });
    altSrc.setData({ type: 'FeatureCollection', features: altFeatures });
    state.key = stateKey;
    state.isEmpty = false;
    if (nextKey !== lastActiveKey) {
      lastActiveKey = nextKey;
      animateActiveRouteIn(map);
    }
  } else {
    cancelRouteAnimation();
    if (state.isEmpty) return;
    activeSrc.setData(EMPTY_FC);
    altSrc.setData(EMPTY_FC);
    state.key = '';
    state.isEmpty = true;
  }
}
