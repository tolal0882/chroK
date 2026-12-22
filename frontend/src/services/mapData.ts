import { parseAreas, type AreaFile } from '../lib/areas';
import { parseReportedStreets, type Reports } from '../lib/reportedStreets';

/** Map files that ship with the app. Not under `/flood/`: the service worker treats that path as an API call. */
const mapDataUrl = (file: string) => `${import.meta.env.BASE_URL}map-data/${file}.geojson`;

async function fetchMapData(file: string): Promise<unknown> {
  const response = await fetch(mapDataUrl(file));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** A missing or broken file is "failed", never an empty list. */
export async function loadReports(): Promise<Reports> {
  try {
    return parseReportedStreets(await fetchMapData('flooded-streets'));
  } catch (error) {
    console.warn('[Chrok] flood reports could not load:', error instanceof Error ? error.message : error);
    return { status: 'failed' };
  }
}

export async function loadAreas(file: 'districts' | 'lost-water'): Promise<AreaFile> {
  try {
    return { status: 'ok', data: parseAreas(await fetchMapData(file)) };
  } catch (error) {
    console.warn(`[Chrok] ${file} could not load:`, error instanceof Error ? error.message : error);
    return { status: 'failed' };
  }
}
