import type { ImageSource, Map as MapLibreMap } from 'maplibre-gl';
import { SIM_BOUNDS, type FloodSim } from '../floodSim';
import { labelAnchorId } from './anchor';
import type { ThemeName } from './constants';
import { REPORTED_LINE } from './reportedLayer';

const SIM = 'chrok-flood-sim';
const [W, S, E, N] = SIM_BOUNDS;

const opacity = (theme: ThemeName) => (theme === 'dark' ? 0.85 : 0.8);

/** The simulated water: above the roads, under the reported streets and the names. */
export function updateSim(map: MapLibreMap, sim: FloodSim, show: boolean, theme: ThemeName): void {
  const visible = show && sim.url !== null;
  const source = map.getSource(SIM) as ImageSource | undefined;
  if (!source) {
    if (!visible || !sim.url) return;
    map.addSource(SIM, { type: 'image', url: sim.url, coordinates: [[W, N], [E, N], [E, S], [W, S]] });
    map.addLayer(
      { id: SIM, type: 'raster', source: SIM, paint: { 'raster-opacity': opacity(theme), 'raster-fade-duration': 0 } },
      map.getLayer(REPORTED_LINE) ? REPORTED_LINE : labelAnchorId(map),
    );
    return;
  }
  if (sim.url && source.url !== sim.url) source.updateImage({ url: sim.url });
  map.setPaintProperty(SIM, 'raster-opacity', opacity(theme));
  map.setLayoutProperty(SIM, 'visibility', visible ? 'visible' : 'none');
}
