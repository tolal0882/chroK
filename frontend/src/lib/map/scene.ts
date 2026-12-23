import type { Map as MapLibreMap } from 'maplibre-gl';
import { iconSvg } from '../../components/icons';
import { HOME, SHICON, places, shelters } from '../../data/places';
import type { Copy } from '../../i18n';
import type { AppState, NavRuntime, PlaceRecord, Ref, RouteKind, ShelterType } from '../../types';
import { alongPath, routeMidpoint } from '../geometry';
import type { AreaFile } from '../areas';
import type { DemoSpot } from '../demoReports';
import type { FloodSim } from '../floodSim';
import { liveTitle, type LiveReports, type LiveSpot } from '../liveReports';
import { DEPTH_COLORS, type Reports } from '../reportedStreets';
import type { RouteService } from '../routeService';
import { setBuildingVisibility } from './buildings';
import type { MarkerManager } from './markers';
import type { Rider } from './navigationSim';
import { updateAreas } from './areaLayers';
import { updateReported } from './reportedLayer';
import { updateSim } from './simLayer';
import { updateRoutes } from './routeLayer';

import type { LatLng } from '../../types';

const SHELTER_COLORS: Record<ShelterType, string> = { P: '#1A73E8', K: '#E37400', M: '#9334E6' };

interface ScenePalette {
  brand: string;
  alt: string;
}

let cachedThemeAttr = '';
let cachedPalette: ScenePalette | null = null;
const midpointCache = new WeakMap<LatLng[], LatLng>();

function getPalette(): ScenePalette {
  const themeAttr = document.documentElement.dataset.theme || 'default';
  if (cachedPalette && cachedThemeAttr === themeAttr) return cachedPalette;
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback = '#888') => styles.getPropertyValue(name).trim() || fallback;
  cachedThemeAttr = themeAttr;
  cachedPalette = {
    brand: read('--brand'),
    alt: read('--mute'),
  };
  return cachedPalette;
}

function cachedMidpoint(pts: LatLng[]): LatLng {
  let mid = midpointCache.get(pts);
  if (!mid) {
    mid = routeMidpoint(pts);
    midpointCache.set(pts, mid);
  }
  return mid;
}

/** The round marker of a rider report. With a tag it is simulated: a dashed outline and the word under it. */
const livePin = (spot: LiveSpot, tag?: string): string =>
  `<span class="live-pin${spot.depth === 'ankle' ? ' pale' : ''}${tag ? ' simulated' : ''}" style="--c:${DEPTH_COLORS[spot.depth ?? 'unknown']}">${iconSvg(spot.blocked && !spot.depth ? 'close' : 'drop')}<b>${spot.riders}</b>${tag ? `<em>${tag}</em>` : ''}</span>`;

export interface SceneEnv {
  getState: () => AppState;
  getNav: () => NavRuntime;
  getMap: () => MapLibreMap | null;
  isReady: () => boolean;
  markers: MarkerManager;
  rider: Rider;
  routeService: RouteService;
  getReports: () => Reports;
  getSim: () => FloodSim;
  getLive: () => LiveReports;
  getDemo: () => DemoSpot | null;
  getAreas: () => { districts: AreaFile; lostWater: AreaFile };
  copy: () => Copy;
  nameOf: (record: PlaceRecord) => string;
  /** "Your location", or the example start when location is off. */
  startName: () => string;
  resolve: (ref: Ref) => PlaceRecord;
  callbacks: { openPlace: (ref: Ref) => void; openLive: (at: LatLng) => void; openDemo: () => void; selectRoute: (kind: RouteKind) => void };
}

/**
 * Draws everything the dashboard state implies on the map: overlay layers,
 * landmark and shelter pins, route bubbles, and the rider.
 */
export function createScene(env: SceneEnv) {
  const { markers, rider, routeService } = env;
  let wasRiding = false;

  function draw(): void {
    const map = env.getMap();
    if (!map) return;
    const state = env.getState();
    const nav = env.getNav();
    const copy = env.copy();
    const { view, cat, cur, R: route, sel } = state;
    const palette = getPalette();
    const { brand, alt } = palette;
    const routesOn = Boolean(route && (view === 'dir' || view === 'nav'));

    if (env.isReady()) {
      setBuildingVisibility(map, state.lay.b3d);
      updateAreas(map, { ...env.getAreas(), showDistricts: state.lay.districts, showLostWater: state.lay.lostWater, lang: state.lang });
      updateReported(map, env.getReports(), state.lay.reported || routesOn, routesOn && !route?.placeholder);
      /* Routes never read the simulation, so it is not drawn with them. */
      updateSim(map, env.getSim(), state.lay.sim && view !== 'dir' && view !== 'nav', document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
      /* Only routes that have a card are drawn, so the map never shows a time the cards do not. */
      const drawn = route && view === 'dir' && !route.placeholder ? routeService.cardKinds(route, state.mode, sel) : undefined;
      updateRoutes(map, { routesOn, route, view, selected: sel, colors: palette, kinds: drawn });
    }

    markers.beginSync();

    if (state.lay.places && view === 'search') {
      places.forEach((place, index) => {
        if (index === 0) return;
        const selected = cur && cur.kind === 'p' && cur.i === index;
        markers.sync(`place:${index}`, place.p, `<span class="map-pin place${selected ? ' on' : ''}">${iconSvg('pin')}</span>`, {
          click: () => env.callbacks.openPlace({ kind: 'p', i: index }),
          title: env.nameOf(place),
          z: 320 + index,
        });
      });
    }

    if (state.lay.shelters) {
      shelters.forEach((shelter, index) => {
        /* Shelters, fuel and markets left the home screen; their pins show only for a chosen category. */
        const visible = view === 'explore' && (cat === 0 || (cat === 1 && shelter.ty === 'P') || (cat === 2 && shelter.ty === 'K'));
        if (!visible) return;
        const selected = cur && cur.kind === 'h' && cur.i === index;
        markers.sync(
          `shelter:${index}`,
          shelter.p,
          `<span class="map-pin${selected ? ' on' : ''}" style="--c:${SHELTER_COLORS[shelter.ty]}">${iconSvg(SHICON[shelter.ty] as 'mall' | 'fuel' | 'market')}</span>`,
          { click: () => env.callbacks.openPlace({ kind: 'h', i: index }), title: env.nameOf(shelter), z: 340 + index },
        );
      });
    }

    /* Live rider reports: one round marker for each spot, never a painted street. */
    if (view !== 'search') {
      env.getLive().spots.forEach((spot) => {
        markers.sync(
          `live:${spot.at}`,
          spot.at,
          livePin(spot),
          { click: view === 'nav' ? undefined : () => env.callbacks.openLive(spot.at), title: liveTitle(copy, spot, Date.now()), z: 480 },
        );
      });
      const demo = env.getDemo();
      if (demo) {
        markers.sync('demo', demo.at, livePin(demo, copy.demoTag), {
          click: view === 'nav' ? undefined : env.callbacks.openDemo,
          title: `${copy.demoTag}: ${liveTitle(copy, demo, Date.now())}`,
          z: 490,
        });
      }
    }

    if (routesOn && route) {
      if (view === 'dir' && !route.placeholder) {
        const cards = routeService.cardKinds(route, state.mode, sel);
        const roles = routeService.roles(route, cards);
        const ROLE_LABEL = { plovChrok: copy.routePlov, shortest: copy.routeShortest, other: copy.routeOther };
        cards.forEach((kind, idx) => {
          const pts = route[kind];
          if (!pts || pts.length < 2) return;
          const tone = kind === sel ? brand : alt;
          const minutes = routeService.eta(route, kind, state.mode);
          const role = roles.get(kind) ?? 'other';
          const label = ROLE_LABEL[role];
          markers.sync(
            `route:${kind}`,
            cachedMidpoint(pts),
            `<button class="route-bub${kind === sel ? ' on' : ''}" style="--c:${tone}" aria-pressed="${kind === sel}" aria-label="${label}, ${minutes} ${copy.min}"><b>${minutes} ${copy.min}</b><small>${label}</small></button>`,
            { click: () => env.callbacks.selectRoute(kind), title: label, offset: [0, -12 - idx * 4], z: kind === sel ? 560 : 520 + idx },
          );
        });
      }
      const destination = cur ? env.resolve(cur).p : route[sel][route[sel].length - 1];
      markers.sync('dest', destination, `<span class="dest-pin" style="--c:#EA4335">${iconSvg('flag')}</span>`, {
        title: cur ? env.nameOf(env.resolve(cur)) : '',
        z: 1200,
      });
    } else if (cur && view === 'place') {
      const target = env.resolve(cur);
      markers.sync('dest', target.p, `<span class="dest-pin">${iconSvg(cur.kind === 'p' ? 'pin' : 'shelter')}</span>`, {
        title: env.nameOf(target),
        z: 1200,
      });
    }

    const riding = Boolean(view === 'nav' && nav.path);
    const hadRider = Boolean(rider.marker);
    /* Always anchor the blue dot to the user's real live GPS position (HOME); during active riding, navigationSim drives smooth rider.latLng. */
    const riderPos: LatLng = riding && hadRider && rider.latLng ? rider.latLng : [HOME[0], HOME[1]];
    rider.latLng = riderPos;
    rider.marker = markers.sync(
      'rider',
      riderPos,
      `<div class="me-mark"><span class="me-halo"></span>${riding ? '<span class="me-arrow-wrap"><i class="me-arrow"></i></span>' : ''}<span class="me-dot"></span></div>`,
      { title: env.startName(), z: 1000 },
    );
    if (riding && nav.path && rider.marker && (!hadRider || !wasRiding)) {
      const position = alongPath(nav.path, nav.progress);
      const arrow = rider.marker.getElement()?.querySelector<HTMLElement>('.me-arrow-wrap');
      if (arrow) arrow.style.transform = `rotate(${position.bear}deg)`;
    }
    wasRiding = riding;

    markers.endSync();
  }

  return { draw };
}
