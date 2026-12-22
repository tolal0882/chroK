/** A map file with areas (district borders, lost water). */
export type AreaFile = { status: 'idle' } | { status: 'loading' } | { status: 'failed' } | { status: 'ok'; data: GeoJSON.FeatureCollection };

/** Checks an area file, or throws. */
export function parseAreas(json: unknown): GeoJSON.FeatureCollection {
  const data = json as GeoJSON.FeatureCollection;
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) throw new Error('no areas');
  if (!data.features.every(({ geometry }) => geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon')) throw new Error('not an area');
  return data;
}

/** The middle of an area by its size, for its name on the map. [lng, lat] */
export function areaCenter(ring: GeoJSON.Position[]): GeoJSON.Position {
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 1; i < ring.length; i += 1) {
    const cross = ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
    area += cross;
    x += (ring[i - 1][0] + ring[i][0]) * cross;
    y += (ring[i - 1][1] + ring[i][1]) * cross;
  }
  return area ? [x / (3 * area), y / (3 * area)] : ring[0];
}
