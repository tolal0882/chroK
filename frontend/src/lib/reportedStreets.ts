import type { LatLng } from '../types';
import { distanceToPathMeters } from './geometry';

export const DEPTHS = ['ankle', 'hub', 'exhaust', 'knee', 'unknown'] as const;
export type Depth = (typeof DEPTHS)[number];

/** Darker means deeper. */
export const DEPTH_COLORS: Record<Depth, string> = {
  ankle: '#6DBDFF',
  hub: '#1F7AF0',
  exhaust: '#1541B5',
  knee: '#081D58',
  unknown: '#8A94A6',
};

/** One street from `public/map-data/flooded-streets.geojson`. */
export interface ReportedStreet {
  street: string;
  area: string;
  when: string;
  depth: Depth;
  verified: boolean;
  source: string;
  sourceUrl?: string;
  alsoReportedBy?: string;
  alsoReportedUrl?: string;
  /** The drawn line. It can have more than one part. */
  parts: LatLng[][];
}

export type Reports =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ok'; streets: ReportedStreet[]; data: GeoJSON.FeatureCollection };

const webLink = (value: unknown): string | undefined =>
  typeof value === 'string' && /^https?:\/\//.test(value) ? value : undefined;

const text = (value: unknown): string => {
  if (typeof value !== 'string' || !value.trim()) throw new Error('missing text');
  return value.trim();
};

const toPart = (line: unknown): LatLng[] => {
  if (!Array.isArray(line) || line.length < 2) throw new Error('short line');
  return line.map((point) => {
    const [lng, lat] = point as unknown[];
    if (typeof lng !== 'number' || typeof lat !== 'number' || !Number.isFinite(lng) || !Number.isFinite(lat)) throw new Error('bad point');
    return [lat, lng];
  });
};

/** Reads the file, or throws. One broken street fails the whole file, so no report goes missing unseen. */
export function parseReportedStreets(json: unknown): Extract<Reports, { status: 'ok' }> {
  const data = json as GeoJSON.FeatureCollection;
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) throw new Error('no streets');
  const streets = data.features.map(({ geometry, properties: p }): ReportedStreet => {
    if (geometry?.type !== 'LineString' && geometry?.type !== 'MultiLineString') throw new Error('not a line');
    const parts = (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates).map(toPart);
    if (!parts.length) throw new Error('no line');
    return {
      street: text(p?.street),
      area: text(p?.area),
      when: text(p?.when),
      /* A depth word this app does not know is "not known", never a guess. */
      depth: DEPTHS.includes(p?.depth) ? (p?.depth as Depth) : 'unknown',
      verified: p?.verified === true,
      source: text(p?.source),
      sourceUrl: webLink(p?.source_url),
      alsoReportedBy: typeof p?.also_reported_by === 'string' ? p.also_reported_by : undefined,
      alsoReportedUrl: webLink(p?.also_reported_url),
      parts,
    };
  });
  /* The map draws from the checked values, not the raw file. */
  const features = streets.map((street, index): GeoJSON.Feature => ({
    type: 'Feature',
    properties: { index, depth: street.depth, level: DEPTHS.indexOf(street.depth) % (DEPTHS.length - 1) },
    geometry: { type: 'MultiLineString', coordinates: street.parts.map((part) => part.map(([lat, lng]) => [lng, lat])) },
  }));
  return { status: 'ok', streets, data: { type: 'FeatureCollection', features } };
}

/** Metres from a point to the nearest part of a reported street. */
export const metersToStreet = (point: LatLng, street: ReportedStreet): number =>
  Math.min(...street.parts.map((part) => distanceToPathMeters(point, part)));
