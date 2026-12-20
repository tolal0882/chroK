import type { Map as MapLibreMap } from 'maplibre-gl';
import { iconSvg } from '../../components/icons';
import { HOME, SHICON, places, shelters } from '../../data/places';
import { spots } from '../../data/floodSpots';
import type { Copy } from '../../i18n';
import type { AppState, NavRuntime, PlaceRecord, Ref, RouteKind, ShelterType } from '../../types';
import { levelOf } from '../floodRisk';
import { alongPath, routeMidpoint } from '../geometry';
import type { RouteService } from '../routeService';
import { setBuildingVisibility } from './buildings';
import { updateFloodImages } from './floodImages';
import { updateFlood } from './floodLayer';
import type { MarkerManager } from './markers';
import type { createRadar } from './radar';
import type { Rider } from './navigationSim';
import { routeTrafficTone, updateRoutes } from './routeLayer';
import { ensureTrafficLayer } from './traffic';

import type { LatLng } from '../../types';

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SHELTER_COLORS: Record<ShelterType, string> = { P: '#1A73E8', K: '#E37400', M: '#9334E6' };

interface ScenePalette {
  brand: string;
  halo: string;
  alt: string;
  safe: string;
  watch: string;
  avoid: string;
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
    halo: read('--route-halo'),
    alt: read('--mute'),
    safe: read('--flood-safe', '') || read('--dry'),
    watch: read('--flood-watch', '') || read('--amber'),
    avoid: read('--flood-avoid', '') || read('--crimson'),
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

export interface SceneEnv {
  getState: () => AppState;
  getNav: () => NavRuntime;
  getMap: () => MapLibreMap | null;
  isReady: () => boolean;
  markers: MarkerManager;
  rider: Rider;
  radar: ReturnType<typeof createRadar>;
  routeService: RouteService;
  copy: () => Copy;
  nameOf: (record: PlaceRecord) => string;
  resolve: (ref: Ref) => PlaceRecord;
  getFocusSpot: () => number | null;
  callbacks: { openPlace: (ref: Ref) => void; selectRoute: (kind: RouteKind) => void };
}

/**
 * Draws everything the dashboard state implies on the map: overlay layers,
 * flood labels, landmark and shelter pins, route bubbles, and the rider.
 */
export function createScene(env: SceneEnv) {
  const { markers, rider, radar, routeService } = env;
  let wasRiding = false;

  function draw(): void {
    const map = env.getMap();
    if (!map) return;
    const state = env.getState();
    const nav = env.getNav();
    const copy = env.copy();
    const { view, cat, cur, R: route, sel, T: step } = state;
    const palette = getPalette();
    const { brand, alt, safe, watch, avoid } = palette;
    const colors = { safe, watch, avoid };

    const showFlood = state.lay.flood && !(view === 'explore' && cat >= 0 && cat !== 3);
    /* "When to leave" draws its picked route once the real one has loaded. */
    const routesOn = Boolean(route && (view === 'dir' || view === 'nav' || (view === 'leave' && !route.placeholder)));

    if (env.isReady()) {
      radar.setVisible(map, state.lay.radar && view !== 'nav' && view !== 'place', step);
      ensureTrafficLayer(map, step, state.lay.traffic);
      updateFlood(map, { show: showFlood, colors, spots, step, selectedIndex: cur && cur.kind === 's' ? cur.i : -1 });
      updateFloodImages(map, showFlood, spots, step);
      setBuildingVisibility(map, state.lay.b3d);
      updateRoutes(map, { routesOn, route, view, selected: sel, step, colors: palette, maxWater: routeService.maxWater });
    }

    markers.beginSync();

    if (showFlood && view !== 'nav' && view !== 'dir') {
      /* Home: the place the forecast panel follows gets a big label with its name, even at 0 cm. */
      const focus = view === 'explore' ? env.getFocusSpot() : null;
      spots.forEach((spot, index) => {
        const depth = spot.d[step] ?? 0;
        const main = index === focus;
        if (!(depth > 0) && !main) return; // no "0 cm" labels on a dry map
        const color = colors[levelOf(depth)];
        const selected = cur && cur.kind === 's' && cur.i === index;
        const ring = selected ? `box-shadow:0 0 0 4px color-mix(in srgb,${color} 30%,transparent)` : '';
        const html = main
          ? `<span class="flood-lbl main">${escapeHtml(env.nameOf(spot))}<b>${depth} cm</b></span>`
          : `<span class="flood-lbl" style="--c:${color};${ring}">${depth} cm</span>`;
        markers.sync(`flood:${index}`, spot.p, html, {
          click: () => env.callbacks.openPlace({ kind: 's', i: index }),
          title: `${env.nameOf(spot)} · ${depth} cm`,
          z: main ? 400 : 200 + index,
        });
      });
    }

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

    if (routesOn && route) {
      const available = route.availableKinds?.length ? route.availableKinds : (['dry', 'fast'] as RouteKind[]);
      if (view === 'dir' && !route.placeholder) {
        const cards = routeService.cardKinds(route, step, state.mode, sel);
        const roles = routeService.roles(route, cards, step);
        const ROLE_LABEL = { dry: copy.routeDry, leastWater: copy.routeLeastWater, shortest: copy.routeShortest, other: copy.routeOther };
        available.forEach((kind, idx) => {
          const pts = route[kind];
          if (!pts || pts.length < 2) return;
          const water = routeService.maxWater(route, kind, step);
          const congs = kind === 'dry' ? route.congD : kind === 'fast' ? route.congF : route.congA;
          const fallbackTone = kind === 'dry' ? brand : water >= 25 ? avoid : water >= 10 ? watch : alt;
          const tone = routeTrafficTone(congs, fallbackTone);
          const minutes = routeService.eta(route, kind, step, state.mode);
          const label = ROLE_LABEL[roles.get(kind) ?? 'other'];
          markers.sync(
            `route:${kind}`,
            cachedMidpoint(pts),
            `<button class="route-bub${kind === sel ? ' on' : ''}" style="--c:${tone}" aria-pressed="${kind === sel}" aria-label="${label}, ${minutes} ${copy.min}, ${water > 0 ? `${water} cm` : copy.safe}"><b>${minutes} ${copy.min}</b><small>${water > 0 ? `${water} cm` : copy.safe}</small></button>`,
            { click: () => env.callbacks.selectRoute(kind), title: label, offset: [0, -12 - idx * 4], z: kind === sel ? 560 : 520 + idx },
          );
        });
      }
      const selCongs = sel === 'dry' ? route.congD : sel === 'fast' ? route.congF : route.congA;
      const destTone = routeTrafficTone(selCongs, '#EA4335');
      const destination = cur ? env.resolve(cur).p : route[sel][route[sel].length - 1];
      markers.sync('dest', destination, `<span class="dest-pin" style="--c:${destTone}">${iconSvg('flag')}</span>`, {
        title: cur ? env.nameOf(env.resolve(cur)) : '',
        z: 1200,
      });
    } else if (cur && view === 'place' && cur.kind !== 's') {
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
      { title: copy.yourLoc, z: 1000 },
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
