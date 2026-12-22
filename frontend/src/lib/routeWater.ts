import type { FloodSpot, LatLng } from '../types';
import { FLOOD_IMAGE_SETS } from './map/floodImageSets';
import type { FloodImageSet } from './map/floodImages';

/**
 * Water on a route, read from the same flood images the map draws.
 *
 * Each day image stores relative depth in its alpha channel (see
 * prototypes/lowground-fill: alpha = 95 + 140 * t). The map shows a hotspot's
 * image at a step only while that hotspot's forecast depth is above 0, so a
 * route has water at a step only where it crosses a wet pixel of a shown image.
 *
 * Depth in cm = the hotspot's forecast depth at that step, scaled by how deep
 * that pixel is compared with the deepest pixel of the same image at that step,
 * and at least 1 cm wherever the route touches water.
 */

const STEPS = 5;
/** Alpha at or above this is drawn water (lower values are resize fringe). */
const WET_ALPHA = 60;
/** Distance between route samples, in metres (images are about 2 m per pixel). */
const SAMPLE_M = 3;

interface Grid {
  set: FloodImageSet;
  width: number;
  height: number;
  west: number;
  east: number;
  northY: number;
  southY: number;
  /** One alpha byte per pixel, per step. */
  alpha: Uint8Array[];
  /** Highest relative depth (0..1) in the image, per step. */
  tMax: number[];
}

export interface RouteWater {
  /** Deepest water on the route, in cm (0 = the route touches no water on the map). */
  cm: number;
  /** Index into the flood spots of the deepest place, or null when dry. */
  spot: number | null;
}

let grids: Grid[] | null = null;
let loading: Promise<void> | null = null;
const readyListeners = new Set<() => void>();

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const relDepth = (a: number) => Math.min(1, Math.max(0, (a - 95) / 140));

function loadAlpha(url: string, background: boolean): Promise<{ data: Uint8Array; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    if (background) img.fetchPriority = 'low';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return reject(new Error('no 2d context'));
      ctx.drawImage(img, 0, 0);
      const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const data = new Uint8Array(canvas.width * canvas.height);
      for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
      resolve({ data, width: canvas.width, height: canvas.height });
    };
    img.onerror = () => reject(new Error(`flood image failed: ${url}`));
    img.src = url;
  });
}

async function loadGrid(set: FloodImageSet, background: boolean): Promise<Grid> {
  const layers = await Promise.all(
    Array.from({ length: STEPS }, (_, step) =>
      loadAlpha(new URL(`${import.meta.env.BASE_URL}${set.folder}/day-${step}.webp`, window.location.href).href, background),
    ),
  );
  const [[west, north], [east], , [, south]] = set.coordinates;
  return {
    set,
    width: layers[0].width,
    height: layers[0].height,
    west,
    east,
    northY: mercY(north),
    southY: mercY(south),
    alpha: layers.map((l) => l.data),
    tMax: layers.map((l) => {
      let max = 0;
      for (let i = 0; i < l.data.length; i++) if (l.data[i] >= WET_ALPHA) max = Math.max(max, relDepth(l.data[i]));
      return max;
    }),
  };
}

/** Starts reading the flood images once. Resolves when route water can be measured. */
export function loadRouteWater(background = false): Promise<void> {
  if (!loading) {
    loading = Promise.all(FLOOD_IMAGE_SETS.map((set) => loadGrid(set, background)))
      .then((loaded) => {
        grids = loaded;
        routeCache = new WeakMap();
        readyListeners.forEach((fn) => fn());
      })
      .catch((err) => {
        loading = null;
        console.warn('[routeWater]', err);
      });
  }
  return loading;
}

export const routeWaterReady = () => grids !== null;

/** Calls fn once the flood images are read. Returns an unsubscribe function. */
export function onRouteWaterReady(fn: () => void): () => void {
  readyListeners.add(fn);
  return () => readyListeners.delete(fn);
}

/** Per-sample water along a path, cached per path array and spot depths. */
interface Samples {
  key: string;
  /** For each step: deepest cm and spot per sample. */
  cm: Uint16Array[];
  spot: Int8Array[];
}

let routeCache = new WeakMap<LatLng[], Samples>();

function samplePoints(path: LatLng[]): LatLng[] {
  const out: LatLng[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [la1, lo1] = path[i];
    const [la2, lo2] = path[i + 1];
    const dy = (la2 - la1) * 111_320;
    const dx = (lo2 - lo1) * 111_320 * Math.cos((la1 * Math.PI) / 180);
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / SAMPLE_M));
    for (let k = 0; k < n; k++) out.push([la1 + ((la2 - la1) * k) / n, lo1 + ((lo2 - lo1) * k) / n]);
  }
  if (path.length) out.push(path[path.length - 1]);
  return out;
}

/** Deepest relative depth within one pixel of the point, or -1 when dry. */
function wetAt(grid: Grid, step: number, lat: number, lng: number): number {
  if (lng < grid.west || lng > grid.east) return -1;
  const y = mercY(lat);
  if (y > grid.northY || y < grid.southY) return -1;
  const px = Math.floor(((lng - grid.west) / (grid.east - grid.west)) * grid.width);
  const py = Math.floor(((grid.northY - y) / (grid.northY - grid.southY)) * grid.height);
  const alpha = grid.alpha[step];
  let best = -1;
  for (let oy = -1; oy <= 1; oy++) {
    const yy = py + oy;
    if (yy < 0 || yy >= grid.height) continue;
    for (let ox = -1; ox <= 1; ox++) {
      const xx = px + ox;
      if (xx < 0 || xx >= grid.width) continue;
      const a = alpha[yy * grid.width + xx];
      if (a >= WET_ALPHA) best = Math.max(best, relDepth(a));
    }
  }
  return best;
}

function measure(path: LatLng[], spots: FloodSpot[]): Samples | null {
  if (!grids) return null;
  const key = spots.map((s) => s.d.join(',')).join('|');
  const cached = routeCache.get(path);
  if (cached && cached.key === key) return cached;
  const pts = samplePoints(path);
  const spotIndex = grids.map((g) => spots.findIndex((s) => s.n === g.set.spotName));
  const cm: Uint16Array[] = [];
  const spot: Int8Array[] = [];
  for (let step = 0; step < STEPS; step++) {
    const cmRow = new Uint16Array(pts.length);
    const spotRow = new Int8Array(pts.length).fill(-1);
    for (let g = 0; g < grids.length; g++) {
      const si = spotIndex[g];
      const forecast = si >= 0 ? (spots[si].d[step] ?? 0) : 0;
      if (forecast <= 0) continue; // the map hides this image at this step
      const grid = grids[g];
      const tMax = grid.tMax[step];
      for (let i = 0; i < pts.length; i++) {
        const t = wetAt(grid, step, pts[i][0], pts[i][1]);
        if (t < 0) continue;
        const depth = Math.max(1, Math.round(tMax > 0 ? (forecast * t) / tMax : forecast));
        if (depth > cmRow[i]) {
          cmRow[i] = depth;
          spotRow[i] = si;
        }
      }
    }
    cm.push(cmRow);
    spot.push(spotRow);
  }
  const samples = { key, cm, spot };
  routeCache.set(path, samples);
  return samples;
}

/**
 * Water the map draws on `path` at `step`. `from` (0..1) skips the part of the
 * route already ridden. Returns null until the flood images are read.
 */
export function mapWaterOnRoute(path: LatLng[], step: number, spots: FloodSpot[], from = 0): RouteWater | null {
  if (!path || path.length < 2) return { cm: 0, spot: null };
  const samples = measure(path, spots);
  if (!samples) return null;
  const s = Math.max(0, Math.min(STEPS - 1, step));
  const cmRow = samples.cm[s];
  const spotRow = samples.spot[s];
  const start = Math.floor(Math.max(0, Math.min(1, from)) * (cmRow.length - 1));
  let cm = 0;
  let spot: number | null = null;
  for (let i = start; i < cmRow.length; i++) {
    if (cmRow[i] > cm) {
      cm = cmRow[i];
      spot = spotRow[i] >= 0 ? spotRow[i] : null;
    }
  }
  return { cm, spot };
}
