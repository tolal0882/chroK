import { isTelegramMiniApp } from '../../lib/platform/telegramMiniApp';
import type { PlaceLabel, PlaceLabels } from '../../lib/placeLabels';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { clockText, copyFor, formatDistance, nameOf as nameInLanguage } from '../../i18n';
import { distanceMeters, distanceToPathMeters, pathOf } from '../../lib/geometry';
import { createMapController, type MapController } from '../../lib/map/mapController';
import type { MapStyleId } from '../../lib/map/customStyle';
import { getPreference, setPreference } from '../../lib/platform/preferences';
import { createRouteService } from '../../lib/routeService';
import { useFloodSim } from '../../hooks/useFloodSim';
import { metersToStreet, type Reports } from '../../lib/reportedStreets';
import type { AreaFile } from '../../lib/areas';
import { loadAreas, loadReports } from '../../services/mapData';
import { useRainForecast } from '../../hooks/useRainForecast';
import { useLiveReports } from '../../hooks/useLiveReports';
import { deliverReport, withSecondRider, type DemoSpot } from '../../lib/demoReports';
import { nearestSpot } from '../../lib/liveReports';
import { rainNowFrom, type RainNow } from '../../lib/rain';
import { readSavedPlaces, writeSavedPlaces, type SavedKind, type SavedPlaces } from '../../lib/savedPlaces';
import { authService } from '../../services/authService';
import { fetchRainNowcast, planLiveRoute, sendFloodReport, startVisibilityPolling, trackUserAction, type FloodReport, type ReportResult } from '../../services/apiClient';
import { currentFix, GOOD_FIX_M } from '../../services/riderPosition';
import { DEMO_MODE } from '../../config';
import { HOME, LIVE_HEADING, isInPhnomPenh, resolveRecord, setCustomPin, setHomeLocation, setLiveHeading, setLiveMotion } from '../../services/floodData';
import { useBottomSheet } from '../../hooks/useBottomSheet';
import { useLiquidGlass } from '../../hooks/useLiquidGlass';
import { useMapStyle } from '../../hooks/useMapStyle';
import { useTheme, type ThemePref } from '../../hooks/useTheme';
import { useToast } from '../../hooks/useToast';
import { isWideNow, useViewport } from '../../hooks/useViewport';
import type { Lang, LatLng, LayerName, NavRuntime, PlaceRecord, Ref, RouteKind, RouteModel, View } from '../../types';
import { createInitialState, reducer } from './state';
import type { LocaleContextValue, ViewContextValue } from './ViewContext';

const DEFAULT_TARGET: Ref = { kind: 'p', i: 1 };

/**
 * The dashboard's brain: state, the map controller, the bottom sheet, and every
 * user command. Components receive plain values and callbacks from here.
 */
/** Phone landscape: the side panel opens at start, so the main button is in reach. */
const isLandscapePhone = () => typeof window !== 'undefined' && innerHeight < 600 && innerWidth > innerHeight;

/** How close a reported street must be to count as "near you". */
const NEAR_REPORT_M = 500;

export function useDashboard() {
  const appRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const dirTopRef = useRef<HTMLDivElement>(null);
  const mapElementRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);

  const [state, dispatch] = useReducer(reducer, undefined, () => createInitialState(getPreference('lang', 'en') as Lang, isWideNow() || isLandscapePhone()));
  const stateRef = useRef(state);
  stateRef.current = state;

  const nav = useRef<NavRuntime>({ path: null, progress: 0, arrived: false });
  const mapController = useRef<MapController | null>(null);
  const pendingMapAction = useRef<(() => void) | null>(null);
  const [navTick, setNavTick] = useState(0);
  const [mapFailed, setMapFailed] = useState(false);
  const [accountMode, setAccountMode] = useState<'hover' | 'press' | null>(null);
  const [focusSearchTick, setFocusSearchTick] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [startingNav, setStartingNav] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'requesting' | 'active' | 'denied'>('idle');
  const [locateMode, setLocateMode] = useState<'idle' | 'located' | 'compass'>('idle');
  const locateModeRef = useRef<'idle' | 'located' | 'compass'>('idle');
  locateModeRef.current = locateMode;
  const gpsWatchRef = useRef<number | null>(null);
  const gpsGenRef = useRef(0);
  const gpsStatusRef = useRef<'idle' | 'requesting' | 'active' | 'denied'>('idle');
  gpsStatusRef.current = gpsStatus;
  const hasLiveGpsRef = useRef(false);
  const hasAutoCenteredRef = useRef(false);
  /* Set once you pan the map or open a place: a late first GPS fix must not pull the camera away from it. */
  const userMovedMapRef = useRef(false);
  const compassActiveRef = useRef(false);
  const detachCompassRef = useRef<(() => void) | null>(null);
  const lastRerouteTsRef = useRef(0);
  const routeReqRef = useRef(0);
  const routeDebounceRef = useRef<number | null>(null);
  const routeHoldTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const [homeRev, setHomeRev] = useState(0);
  const live = useLiveReports();
  const liveRef = useRef(live);
  liveRef.current = live;
  /* Demo mode: memory only, so a reload turns it off. Its report never joins the real ones above. */
  const [demoOn, setDemoOn] = useState(false);
  const demoOnRef = useRef(demoOn);
  demoOnRef.current = demoOn;
  const [demoSpot, setDemoSpot] = useState<DemoSpot | null>(null);
  const demoSpotRef = useRef(demoSpot);
  demoSpotRef.current = demoSpot;
  /* A report waits here while the rider moves the pin. */
  const [reportStep, setReportStep] = useState<'locating' | 'pin' | null>(null);
  const pinDone = useRef<((at: LatLng | null) => void) | null>(null);
  const lastPin = useRef<LatLng | null>(null);

  const [mapDataReady, setMapDataReady] = useState(() =>
    !(isTelegramMiniApp() && matchMedia('(pointer: coarse)').matches));
  const [reports, setReports] = useState<Reports>({ status: 'loading' });
  const reportsRef = useRef(reports);
  reportsRef.current = reports;
  const [districts, setDistricts] = useState<AreaFile>({ status: 'idle' });
  const [lostWater, setLostWater] = useState<AreaFile>({ status: 'idle' });
  const areasRef = useRef({ districts, lostWater });
  areasRef.current = { districts, lostWater };
  const rainForecast = useRainForecast();
  const floodSim = useFloodSim(state.lay.sim);
  const simRef = useRef(floodSim.sim);
  simRef.current = floodSim.sim;
  const [rain, setRain] = useState<RainNow>({ status: 'loading' });

  const copy = useMemo(() => copyFor(state.lang), [state.lang]);
  /* Without a real GPS point every route starts at the fixed point in data/places.ts. */
  const startName = () => {
    const t = copyFor(stateRef.current.lang);
    return hasLiveGpsRef.current ? t.yourLoc : t.exampleStart;
  };
  const nameOf = useCallback((record: PlaceRecord) => nameInLanguage(stateRef.current.lang, record), []);
  const toast = useToast();
  const theme = useTheme();
  const { toggle: toggleThemeAction, setMode: setThemeModeAction } = theme;
  const mapStyle = useMapStyle();
  const { setStyle: setMapStyleAction } = mapStyle;
  const liquidGlass = useLiquidGlass();
  const { setLevel: setGlassLevelAction, toggle: toggleGlassAction } = liquidGlass;
  const themeRef = useRef(theme.theme);
  themeRef.current = theme.theme;
  const mapStyleRef = useRef(mapStyle.style);
  mapStyleRef.current = mapStyle.style;
  const viewport = useViewport(appRef, topRef);
  const routeService = useMemo(
    () => createRouteService({
      home: HOME,
      resolve: resolveRecord,
      getLiveSpots: () => liveRef.current.status === 'ok' ? liveRef.current.spots : null,
      getStreets: () => (reportsRef.current.status === 'ok' ? reportsRef.current.streets : null),
    }),
    [],
  );

  const toggleDrawerRef = useRef<() => void>(() => {});
  const onToggleDrawerStable = useCallback(() => toggleDrawerRef.current(), []);
  const sheet = useBottomSheet({ appRef, wide: viewport.wide, view: state.view, onToggleDrawer: onToggleDrawerStable });

  const map = () => mapController.current;
  /** Camera moves wait for React to commit, so they measure the new layout. */
  const afterCommit = (job: () => void) => {
    pendingMapAction.current = job;
  };

  /* ---------- map lifecycle ---------- */
  useEffect(() => {
    sheet.setHeight(sheet.snapPoints('explore')[0]);
    const controller = createMapController({
      getState: () => stateRef.current,
      getNav: () => nav.current,
      getContainer: () => mapElementRef.current,
      getTheme: () => themeRef.current,
      getMapStyle: () => mapStyleRef.current,
      copy: () => copyFor(stateRef.current.lang),
      nameOf,
      startName,
      resolve: resolveRecord,
      routeService,
      getReports: () => reportsRef.current,
      getSim: () => simRef.current,
      getLive: () => liveRef.current,
      getDemo: () => demoSpotRef.current,
      getAreas: () => areasRef.current,
      getLayout: () => ({
        wide: viewport.isWide(),
        drawerOpen: stateRef.current.drawerOpen,
        drawerPx: viewport.drawerWidth(),
        sheetPx: sheet.sheetHeightRef.current,
        appHeight: appRef.current?.clientHeight ?? 0,
        dirTopBottom: dirTopRef.current?.getBoundingClientRect().bottom || 160,
      }),
      onNavProgress: () => setNavTick((tick) => tick + 1),
      onFailed: () => {
        setMapFailed(true);
        setMapDataReady(true);
      },
      onBasemap: () => setMapDataReady(true),
      callbacks: {
        openPlace: (ref) => commandsRef.current.openPlace(ref),
        openLive: (at) => dispatch({ type: 'openCard', card: { live: at } }),
        openDemo: () => dispatch({ type: 'openCard', card: 'demo' }),
        selectRoute: (kind) => commandsRef.current.selectRoute(kind),
        userPanned: () => {
          userMovedMapRef.current = true;
          setLocateMode('idle');
          if (stateRef.current.view === 'nav' && stateRef.current.follow) {
            dispatch({ type: 'setFollow', follow: false });
          }
        },
        mapClicked: (latLng, card) => {
          if (pinDone.current) {
            mapController.current?.movePin(latLng);
            return;
          }
          if (stateRef.current.showLay) {
            dispatch({ type: 'closeLayerPanel' });
            return;
          }
          if (stateRef.current.view === 'search') {
            commandsRef.current.back();
            return;
          }
          if (stateRef.current.view === 'nav') return;
          if (card !== null) {
            dispatch({ type: 'openCard', card });
            return;
          }
          if (stateRef.current.card !== null) {
            dispatch({ type: 'closeCard' });
            return;
          }
          trackUserAction('map_pin_drop', { lat: latLng[0], lng: latLng[1] }, HOME);
          const pinRef = setCustomPin(latLng);
          commandsRef.current.openPlace(pinRef);
        },
      },
    });
    mapController.current = controller;
    controller.init();
    controller.home(true);
    document.fonts?.ready.then(() => controller.resize()).catch(() => {});
    return () => {
      controller.destroy();
      mapController.current = null;
    };
    // The controller is created once; everything it needs is read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let active = true;
    const refreshLive = () => {
      fetchRainNowcast().then((sample) => {
        if (active) setRain(rainNowFrom(sample, Date.now()));
      });
    };
    const stopPolling = startVisibilityPolling(refreshLive, 15_000);
    return () => {
      active = false;
      stopPolling();
    };
  }, []);

  const refreshReports = useCallback(() => {
    if (reportsRef.current.status === 'ok') return;
    setReports({ status: 'loading' });
    void loadReports().then((next) => mountedRef.current && setReports(next));
  }, []);

  /* A failed load is tried again when the phone is back online. */
  useEffect(() => {
    if (!mapDataReady) return;
    refreshReports();
    window.addEventListener('online', refreshReports);
    return () => window.removeEventListener('online', refreshReports);
  }, [mapDataReady, refreshReports]);

  useEffect(() => {
    if (mapDataReady) return;
    const timeout = window.setTimeout(() => setMapDataReady(true), 4000);
    return () => window.clearTimeout(timeout);
  }, [mapDataReady]);

  /* An area file loads the first time its layer is on. Turning a failed one off and on tries again. */
  useEffect(() => {
    if (!mapDataReady) return;
    const load = (file: AreaFile, name: 'districts' | 'lost-water', set: (next: AreaFile) => void) => {
      if (file.status === 'ok' || file.status === 'loading') return;
      set({ status: 'loading' });
      void loadAreas(name).then((next) => mountedRef.current && set(next));
    };
    if (state.lay.districts) load(areasRef.current.districts, 'districts', setDistricts);
    if (state.lay.lostWater) load(areasRef.current.lostWater, 'lost-water', setLostWater);
  }, [mapDataReady, state.lay.districts, state.lay.lostWater]);

  /* ---------- real device compass heading (iOS/iPadOS + Android) ---------- */
  const startCompassWatch = useCallback(() => {
    if (compassActiveRef.current || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    const attach = () => {
      if (compassActiveRef.current) return;
      compassActiveRef.current = true;
      let hasAbsolute = false;
      let filteredHeading: number | null = null;

      const screenAngle = (): number => {
        if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number') {
          return screen.orientation.angle;
        }
        const winOrient = (window as Window & { orientation?: number }).orientation;
        return typeof winOrient === 'number' ? winOrient : 0;
      };

      const pushHeading = (raw: number) => {
        const compensated = ((raw + screenAngle()) % 360 + 360) % 360;
        if (filteredHeading === null) {
          filteredHeading = compensated;
        } else {
          const delta = ((compensated - filteredHeading + 540) % 360) - 180;
          if (Math.abs(delta) < 2.5) return;
          filteredHeading = (filteredHeading + delta * 0.14 + 360) % 360;
        }
        setLiveHeading(filteredHeading, 'compass');
      };

      const onAbsolute = (event: DeviceOrientationEvent) => {
        if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
          hasAbsolute = true;
          pushHeading((360 - event.alpha) % 360);
        }
      };

      const onOrient = (event: DeviceOrientationEvent) => {
        const webkitHeading = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
        if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
          pushHeading(webkitHeading);
        } else if (!hasAbsolute && event.absolute && typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
          pushHeading((360 - event.alpha) % 360);
        }
      };

      window.addEventListener('deviceorientationabsolute', onAbsolute as EventListener, true);
      window.addEventListener('deviceorientation', onOrient, true);
      detachCompassRef.current = () => {
        window.removeEventListener('deviceorientationabsolute', onAbsolute as EventListener, true);
        window.removeEventListener('deviceorientation', onOrient, true);
        compassActiveRef.current = false;
      };
    };

    const DevOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient.requestPermission === 'function') {
      DevOrient.requestPermission()
        .then((res) => {
          if (res === 'granted' && mountedRef.current) attach();
        })
        .catch(() => {});
    } else {
      attach();
    }
  }, []);

  /* ---------- real live GPS location & session tracking ---------- */
  const showToast = toast.show;
  const startGpsWatch = useCallback((flyOnFix: boolean, forceCenter = false) => {
    const t = () => copyFor(stateRef.current.lang);
    if (!('geolocation' in navigator)) {
      showToast(t().gpsUnsupported);
      return;
    }
    const gen = ++gpsGenRef.current;
    setGpsStatus('requesting');
    if (gpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchRef.current);
      gpsWatchRef.current = null;
    }

    let firstFix = true;
    let lastTrackedPos: LatLng | null = null;
    let lastCoursePt: LatLng | null = null;
    let lastTrackedTs = 0;

    const handleFix = (pos: GeolocationPosition) => {
      if (!mountedRef.current || gen !== gpsGenRef.current) return;
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = Math.round(pos.coords.accuracy || 0);
      const speedMps = Math.max(0, pos.coords.speed ?? 0);
      const inside = isInPhnomPenh(lat, lng);
      setGpsStatus('active');
      setLiveMotion(speedMps, accuracy);
      try {
        sessionStorage.setItem('chrok-gps-choice', 'granted');
      } catch {
        /* ignore */
      }

      if (inside) {
        const wasUnset = !hasLiveGpsRef.current;
        hasLiveGpsRef.current = true;
        const driftFromHome = distanceMeters(HOME, [lat, lng]);
        const jitterFloor = Math.max(3.5, Math.min(12, accuracy * 0.25));
        // Suppress stopped-at-red-light GPS drift jitter when speed < 1.2 m/s
        if (firstFix || forceCenter || speedMps >= 1.2 || driftFromHome >= jitterFloor) {
          setHomeLocation([lat, lng]);
          setHomeRev((r) => r + 1);
        }

        if (typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) && speedMps >= 1.5) {
          setLiveHeading(pos.coords.heading, 'gps');
          lastCoursePt = [lat, lng];
        } else if (lastCoursePt && accuracy <= 35) {
          const distSinceCourse = distanceMeters(lastCoursePt, [lat, lng]);
          if (distSinceCourse >= 8) {
            const dLat = lat - lastCoursePt[0];
            const dLng = (lng - lastCoursePt[1]) * Math.cos((lat * Math.PI) / 180);
            const course = ((Math.atan2(dLng, dLat) * 180) / Math.PI + 360) % 360;
            setLiveHeading(course, 'gps');
            lastCoursePt = [lat, lng];
          }
        } else {
          lastCoursePt = [lat, lng];
        }
        map()?.draw();
        if (firstFix && (forceCenter || (flyOnFix && !hasAutoCenteredRef.current && !userMovedMapRef.current))) {
          hasAutoCenteredRef.current = true;
          if (forceCenter) map()?.flyTo([lat, lng], 0.85);
          else map()?.home(false, [lat, lng]);
        }

        // If user already had Directions open before GPS locked, immediately refresh from their real location
        const liveState = stateRef.current;
        if (wasUnset && liveState.view === 'dir' && liveState.cur) {
          const ref = liveState.cur;
          const baseRoute = routeService.buildRoute(ref);
          scheduleLiveRouteRef.current?.(ref, baseRoute, liveState.mode, { holdMs: 0, refit: true });
        }

        // Automatic off-route rerouting during active navigation if user takes a different street (> 45m off path)
        if (liveState.view === 'nav' && liveState.R && liveState.cur) {
          const activePts = liveState.R[liveState.sel];
          if (activePts && activePts.length >= 2) {
            const offDist = distanceToPathMeters([lat, lng], activePts);
            const nowMs = Date.now();
            if (offDist > 45 && nowMs - lastRerouteTsRef.current > 8_000) {
              lastRerouteTsRef.current = nowMs;
              const destRef = liveState.cur;
              const dest = resolveRecord(destRef).p;
              const vehicle = (['moto', 'car', 'tuk', 'walk'] as const)[liveState.mode] ?? 'moto';
              showToast(t().offRoute);
              trackUserAction('auto_reroute', { off_route_m: Math.round(offDist), vehicle }, [lat, lng]);
              planLiveRoute({
                origin_lat: lat,
                origin_lng: lng,
                dest_lat: dest[0],
                dest_lng: dest[1],
                vehicle,
              }).then((opts) => {
                const curState = stateRef.current;
                if (
                  !mountedRef.current ||
                  !opts?.length ||
                  curState.view !== 'nav' ||
                  nav.current.arrived ||
                  !curState.R ||
                  !curState.cur ||
                  curState.cur.kind !== destRef.kind ||
                  curState.cur.i !== destRef.i
                ) {
                  return;
                }
                const chosen = opts.find((o) => o.kind === curState.sel) ?? opts[0];
                if (!chosen || chosen.coordinates.length < 2) return;
                const rawCoords = chosen.coordinates.map(([lo, la]) => [la, lo] as LatLng);
                const coords = anchorCoords(rawCoords, [lat, lng], dest);
                const updated: RouteModel = {
                  ...curState.R,
                  [curState.sel]: coords,
                  ...(curState.sel === 'dry'
                    ? { dk: chosen.distance_km, etaD: chosen.eta_min }
                    : curState.sel === 'fast'
                      ? { fk: chosen.distance_km, etaF: chosen.eta_min }
                      : { ak: chosen.distance_km, etaA: chosen.eta_min }),
                };
                nav.current = { path: pathOf(coords), progress: 0, arrived: false };
                dispatch({ type: 'updateNavRoute', route: updated });
                map()?.draw();
              });
            }
          }
        }
      } else if (firstFix && (forceCenter || (flyOnFix && !hasAutoCenteredRef.current))) {
        hasAutoCenteredRef.current = true;
        showToast(t().gpsOutside);
      }

      const now = Date.now();
      const moved = lastTrackedPos ? distanceMeters(lastTrackedPos, [lat, lng]) : Infinity;
      if (firstFix || (moved >= 20 && now - lastTrackedTs >= 15_000)) {
        trackUserAction(
          firstFix ? 'gps_located' : 'gps_move',
          { accuracy_m: accuracy, in_cambodia: inside },
          [lat, lng],
        );
        lastTrackedPos = [lat, lng];
        lastTrackedTs = now;
      }
      firstFix = false;
    };

    const handleErr = (err: GeolocationPositionError) => {
      if (!mountedRef.current || gen !== gpsGenRef.current) return;
      /* Ignore a late getCurrentPosition timeout if watchPosition already locked a live fix. */
      if (err.code !== 1 && gpsStatusRef.current === 'active') return;
      trackUserAction('gps_unavailable', { code: err.code, message: err.message }, HOME);
      if (err.code === 1) {
        if (gpsWatchRef.current !== null) {
          navigator.geolocation.clearWatch(gpsWatchRef.current);
          gpsWatchRef.current = null;
        }
        setGpsStatus('denied');
        showToast(t().gpsDenied);
      } else {
        setGpsStatus('idle');
        showToast(t().gpsRetry);
      }
    };

    // Call getCurrentPosition + watchPosition synchronously inside user gesture for iPadOS / iOS Safari
    navigator.geolocation.getCurrentPosition(handleFix, handleErr, {
      enableHighAccuracy: true,
      timeout: 12_000,
      maximumAge: 3_000,
    });
    gpsWatchRef.current = navigator.geolocation.watchPosition(handleFix, handleErr, {
      enableHighAccuracy: true,
      maximumAge: 5_000,
      timeout: 15_000,
    });
  }, [showToast]);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    trackUserAction('session_start', { width: window.innerWidth, height: window.innerHeight }, HOME);
    if (!('geolocation' in navigator)) {
      return () => {
        mountedRef.current = false;
      };
    }

    // If the browser already granted permission, start silently. Otherwise wait:
    // the locate button asks for location when the user taps it.
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((perm) => {
          if (cancelled || !mountedRef.current) return;
          if (perm.state === 'granted') startGpsWatch(true);
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      mountedRef.current = false;
      gpsGenRef.current += 1;
      if (gpsWatchRef.current !== null) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
      }
      detachCompassRef.current?.();
      detachCompassRef.current = null;
      if (routeDebounceRef.current !== null) {
        window.clearTimeout(routeDebounceRef.current);
        routeDebounceRef.current = null;
      }
      if (routeHoldTimerRef.current !== null) {
        window.clearTimeout(routeHoldTimerRef.current);
        routeHoldTimerRef.current = null;
      }
    };
  }, [startGpsWatch]);

  useEffect(() => {
    map()?.syncTheme();
  }, [theme.theme, mapStyle.style]);

  useEffect(() => {
    map()?.draw();
  }, [state, theme.theme, reports, live, demoSpot, districts, lostWater, floodSim.sim]);

  useEffect(() => {
    const job = pendingMapAction.current;
    pendingMapAction.current = null;
    job?.();
  });

  useEffect(() => {
    const frame = requestAnimationFrame(() => map()?.resize());
    return () => cancelAnimationFrame(frame);
  }, [state.drawerOpen, viewport.cssVars]);

  /* ---------- document-level effects ---------- */
  useEffect(() => {
    document.documentElement.lang = state.lang === 'km' ? 'km' : 'en';
    const label = document.querySelector('#map .map-fallback b');
    if (label) label.textContent = copy.mapUnavailable;
  }, [state.lang, copy.mapUnavailable]);

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.isDark ? '#0A1322' : '#EEF2F8');
  }, [theme.isDark]);

  useEffect(() => {
    setAccountMode(null);
  }, [state.view]);

  useEffect(() => {
    if (focusSearchTick > 0) searchRef.current?.focus();
  }, [focusSearchTick]);

  /* ---------- layout changes ---------- */
  const lastWide = useRef(viewport.wide);
  useEffect(() => {
    if (lastWide.current === viewport.wide) return;
    lastWide.current = viewport.wide;
    if (viewport.wide) dispatch({ type: 'setDrawer', open: true });
    sheet.setHeight(sheet.sheetHeightRef.current || 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport.wide]);

  const lastAppHeight = useRef(viewport.appHeight);
  useEffect(() => {
    const nextHeight = viewport.appHeight;
    const previousHeight = lastAppHeight.current;
    lastAppHeight.current = nextHeight;
    if (!nextHeight || !previousHeight || Math.abs(nextHeight - previousHeight) < 80) return;

    /* Re-snap after rotation or another major visual-viewport change. Relying
       only on orientationchange leaves stale portrait pixels in some PWAs. */
    const frame = requestAnimationFrame(() => {
      const view = stateRef.current.view;
      if (view === 'search' || view === 'nav') return;
      sheet.setHeight(sheet.snapPoints(view)[view === 'dir' || view === 'place' ? 1 : 0]);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport.appHeight]);

  /* ---------- view context for panels ---------- */
  const localeContext: LocaleContextValue = useMemo(
    () => ({
      lang: state.lang,
      copy,
      resolve: resolveRecord,
      nameOf,
      startName: startName(),
      distance: (record) => formatDistance(state.lang, distanceMeters(HOME, record.p)),
      formatMeters: (meters) => formatDistance(state.lang, meters),
      clock: (minutes, short) => clockText(state.lang, minutes, short),
      homeRev,
    }),
    [state.lang, copy, nameOf, homeRev],
  );

  const viewContext: ViewContextValue = useMemo(
    () => ({
      ...localeContext,
      mode: state.mode,
      eta: (route, kind, mode = state.mode) => routeService.eta(route, kind, mode),
      roles: (route, kinds) => routeService.roles(route, kinds),
      reportFor: (route, kind) => routeService.reportFor(route, kind),
      cardKinds: (route, selected) => routeService.cardKinds(route, state.mode, selected),
    }),
    /* The reports change what the routes are called. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [localeContext, state.mode, routeService, reports, live],
  );

  /* ---------- routes: the best route is chosen until the rider picks a card ---------- */
  useEffect(() => {
    const { view, R, sel, selPicked } = state;
    if (view !== 'dir' || selPicked || !R || R.placeholder) return;
    const best = routeService.bestKind(R, R.availableKinds);
    if (best !== sel) dispatch({ type: 'setRoute', kind: best, auto: true });
  }, [state, routeService, reports, live]);

  /* ---------- saved places ---------- */
  const [savedPlaces, setSavedPlaces] = useState<SavedPlaces>(readSavedPlaces);
  const savedRef = useRef(savedPlaces);
  savedRef.current = savedPlaces;
  /** Reported streets within 500 m, nearest first. Null without a real position: "near you" must be true. */
  const nearby = useMemo(() => {
    if (!hasLiveGpsRef.current || reports.status !== 'ok') return null;
    return reports.streets
      .map((street) => ({ street, meters: metersToStreet(HOME, street) }))
      .filter(({ meters }) => meters <= NEAR_REPORT_M)
      .sort((a, b) => a.meters - b.meters)
      .map(({ street }) => street);
    // homeRev: HOME is updated in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reports, homeRev]);
  /** The nearest live report within 500 m. */
  const liveNear = useMemo(
    () => (hasLiveGpsRef.current ? nearestSpot(live.spots, HOME, NEAR_REPORT_M) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, homeRev],
  );
  /* The phone sheet opens small: re-fit it to the answer whenever the answer changes. */
  useEffect(() => {
    if (stateRef.current.view !== 'explore' || viewport.isWide()) return undefined;
    let active = true;
    const fit = () => active && stateRef.current.view === 'explore' && sheet.setHeight(sheet.snapPoints('explore')[0]);
    const frame = requestAnimationFrame(fit);
    /* The Khmer font can come after the text, and the text is then a different height. */
    document.fonts?.ready.then(() => requestAnimationFrame(fit)).catch(() => {});
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rain.status, rainForecast.status, state.lang, reports.status, nearby?.[0], nearby?.length, live.status, Boolean(liveNear), liveNear?.mixed]);

  const savedPin = (kind: SavedKind): Ref | null => {
    const place = savedRef.current[kind];
    if (!place) return null;
    const en = copyFor('en');
    const kmCopy = copyFor('km');
    /* "Home, Toul Kork" like the design: the label, then the saved place's own name. */
    const labelKey = { home: 'placeHome', work: 'placeWork', school: 'placeSchool' } as const;
    const enLabel = en[labelKey[kind]];
    const kmLabel = kmCopy[labelKey[kind]];
    return setCustomPin(place.p, `${enLabel}, ${place.n}`, `${kmLabel} ${place.k || place.n}`, place.n);
  };
  const savedPinRef = useRef(savedPin);
  savedPinRef.current = savedPin;

  /* ---------- commands ---------- */
  const snap = (view: View, index: number) => sheet.snapPoints(view)[index];
  const wideNow = () => viewport.isWide();

  const anchorCoords = (coords: LatLng[], origin: LatLng, dest: LatLng): LatLng[] => {
    const out = coords.map((p) => [...p] as LatLng);
    if (!out.length) return [origin, dest];
    if (distanceMeters(out[0], origin) > 12) out.unshift([origin[0], origin[1]]);
    if (distanceMeters(out[out.length - 1], dest) > 12) out.push([dest[0], dest[1]]);
    return out;
  };

  const ensureLiveOrigin = (): Promise<LatLng> => {
    if (hasLiveGpsRef.current || gpsStatusRef.current === 'denied' || !('geolocation' in navigator)) {
      return Promise.resolve([HOME[0], HOME[1]]);
    }
    return new Promise<LatLng>((resolve) => {
      let settled = false;
      const done = (pt: LatLng) => {
        if (settled) return;
        settled = true;
        resolve(pt);
      };
      const timer = window.setTimeout(() => done([HOME[0], HOME[1]]), 2500);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          window.clearTimeout(timer);
          if (!mountedRef.current) {
            done([HOME[0], HOME[1]]);
            return;
          }
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          if (isInPhnomPenh(lat, lng)) {
            hasLiveGpsRef.current = true;
            setHomeLocation([lat, lng]);
            setHomeRev((r) => r + 1);
            setGpsStatus('active');
            map()?.draw();
            if (gpsWatchRef.current === null) startGpsWatch(false);
            done([lat, lng]);
          } else {
            done([HOME[0], HOME[1]]);
          }
        },
        () => {
          window.clearTimeout(timer);
          done([HOME[0], HOME[1]]);
        },
        { enableHighAccuracy: true, timeout: 4000, maximumAge: 5_000 },
      );
    });
  };

  const mergeLiveRoute = (
    currentBase: RouteModel,
    liveOptions: Awaited<ReturnType<typeof planLiveRoute>>,
    origin: LatLng,
    dest: LatLng,
    modeIndex?: number,
  ): RouteModel => {
    /* No route from the planner: keep it a placeholder. A straight line is not a road. */
    if (!liveOptions?.some((o) => o.coordinates.length >= 2)) return { ...currentBase, placeholder: true };
    const dryOpt = liveOptions.find((o) => o.kind === 'dry');
    const fastOpt = liveOptions.find((o) => o.kind === 'fast');
    const altOpt = liveOptions.find((o) => o.kind === 'alt');
    const availableKinds: RouteKind[] = liveOptions
      .filter((o) => o.coordinates.length >= 2)
      .map((o) => o.kind);
    const dryPts =
      dryOpt && dryOpt.coordinates.length >= 2
        ? anchorCoords(dryOpt.coordinates.map(([lng, lat]) => [lat, lng] as LatLng), origin, dest)
        : [origin, dest];
    const fastPts =
      fastOpt && fastOpt.coordinates.length >= 2
        ? anchorCoords(fastOpt.coordinates.map(([lng, lat]) => [lat, lng] as LatLng), origin, dest)
        : dryPts;
    const altPts =
      altOpt && altOpt.coordinates.length >= 2
        ? anchorCoords(altOpt.coordinates.map(([lng, lat]) => [lat, lng] as LatLng), origin, dest)
        : dryPts;
    return {
      ...currentBase,
      placeholder: false,
      availableKinds: availableKinds.length ? availableKinds : ['dry'],
      dry: dryPts,
      fast: fastPts,
      alt: altPts,
      etaMode: modeIndex,
      ...(dryOpt && dryOpt.coordinates.length >= 2
        ? {
            dk: dryOpt.distance_km,
            etaD: dryOpt.eta_min,
          }
        : {}),
      ...(fastOpt && fastOpt.coordinates.length >= 2
        ? {
            fk: fastOpt.distance_km,
            etaF: fastOpt.eta_min,
          }
        : {}),
      ...(altOpt && altOpt.coordinates.length >= 2
        ? {
            ak: altOpt.distance_km,
            etaA: altOpt.eta_min,
          }
        : {}),
    };
  };

  const scheduleLiveRouteRef = useRef<
    | ((
        targetRef: Ref,
        baseRoute: RouteModel,
        modeIndex: number,
        opts?: { debounceMs?: number; holdMs?: number; refit?: boolean },
      ) => void)
    | null
  >(null);

  const scheduleLiveRoute = (
    targetRef: Ref,
    baseRoute: RouteModel,
    modeIndex: number,
    opts: { debounceMs?: number; holdMs?: number; refit?: boolean } = {},
  ) => {
    const { debounceMs = 0, holdMs = 0, refit = false } = opts;
    if (routeDebounceRef.current !== null) {
      window.clearTimeout(routeDebounceRef.current);
      routeDebounceRef.current = null;
    }
    const reqId = ++routeReqRef.current;
    setRouteLoading(true);

    const run = () => {
      const startedAt = performance.now();
      const dest = resolveRecord(targetRef).p;
      const vehicle = (['moto', 'car', 'tuk', 'walk'] as const)[modeIndex] ?? 'moto';
      ensureLiveOrigin().then((origin) => {
        if (reqId !== routeReqRef.current) return;
        planLiveRoute({
          origin_lat: origin[0],
          origin_lng: origin[1],
          dest_lat: dest[0],
          dest_lng: dest[1],
          vehicle,
        }).then((liveOptions) => {
          if (reqId !== routeReqRef.current) return;
          const elapsed = performance.now() - startedAt;
          const remaining = Math.max(0, holdMs - elapsed);
          const commit = () => {
            if (reqId !== routeReqRef.current) return;
            setRouteLoading(false);
            if (stateRef.current.view !== 'dir') return;
            const currentBase = stateRef.current.R ?? baseRoute;
            const nextRoute = mergeLiveRoute(currentBase, liveOptions, origin, dest, modeIndex);
            dispatch({ type: 'updateRoute', route: nextRoute });
            afterCommit(() => {
              /* Size the sheet first: the camera frames the route above the sheet's final height. */
              requestAnimationFrame(() => {
                if (!wideNow()) sheet.setHeight(snap('dir', 1));
                if (refit) map()?.flyRoute(nextRoute);
              });
            });
          };
          if (remaining > 0) {
            if (routeHoldTimerRef.current !== null) window.clearTimeout(routeHoldTimerRef.current);
            routeHoldTimerRef.current = window.setTimeout(() => {
              routeHoldTimerRef.current = null;
              commit();
            }, remaining);
          } else {
            commit();
          }
        });
      });
    };

    if (debounceMs > 0) {
      routeDebounceRef.current = window.setTimeout(run, debounceMs);
    } else {
      run();
    }
  };
  scheduleLiveRouteRef.current = scheduleLiveRoute;

  const liquidGlassEnabledRef = useRef(liquidGlass.enabled);
  liquidGlassEnabledRef.current = liquidGlass.enabled;
  const scheduleLiveRouteFnRef = useRef(scheduleLiveRoute);
  scheduleLiveRouteFnRef.current = scheduleLiveRoute;
  const ensureLiveOriginRef = useRef(ensureLiveOrigin);
  ensureLiveOriginRef.current = ensureLiveOrigin;
  const mergeLiveRouteRef = useRef(mergeLiveRoute);
  mergeLiveRouteRef.current = mergeLiveRoute;

  const commands = useMemo(
    () => ({
      openPlace(ref: Ref) {
        routeReqRef.current++;
        if (routeDebounceRef.current !== null) {
          window.clearTimeout(routeDebounceRef.current);
          routeDebounceRef.current = null;
        }
        if (routeHoldTimerRef.current !== null) {
          window.clearTimeout(routeHoldTimerRef.current);
          routeHoldTimerRef.current = null;
        }
        setRouteLoading(false);
        setStartingNav(false);
        const rec = resolveRecord(ref);
        userMovedMapRef.current = true;
        trackUserAction('open_place', { kind: ref.kind, name: rec.n }, rec.p);
        dispatch({ type: 'openPlace', ref, wide: viewport.isWide() });
        afterCommit(() => {
          requestAnimationFrame(() => {
            if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('place')[1]);
          });
          map()?.flyTo(rec.p);
        });
      },

      /** Returns the new route, or null when the destination is where you already are. */
      openDirections(target?: Ref): RouteModel | null {
        const ref = target ?? stateRef.current.cur ?? DEFAULT_TARGET;
        const destRec = resolveRecord(ref);
        if (distanceMeters(HOME, destRec.p) < 60) {
          showToast(startName());
          return null;
        }
        trackUserAction(
          'plan_route',
          { dest: destRec.n, vehicle: (['moto', 'car', 'tuk', 'walk'] as const)[stateRef.current.mode] ?? 'moto' },
          destRec.p,
        );
        setStartingNav(false);
        const route: RouteModel = { ...routeService.buildRoute(ref), placeholder: true };
        dispatch({ type: 'openDirections', ref, route, wide: viewport.isWide() });
        /* Fit tightly to DirectionsPanel content after React lays out #top + #pane so there is zero blank space. */
        afterCommit(() => {
          requestAnimationFrame(() => {
            if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('dir')[1]);
          });
        });
        scheduleLiveRouteFnRef.current(ref, route, stateRef.current.mode, { holdMs: 0, refit: true });
        return route;
      },

      retryDirections() {
        const { cur, R, mode } = stateRef.current;
        if (cur && R) scheduleLiveRouteFnRef.current(cur, R, mode, { refit: true });
      },

      openDefaultDirections() {
        commandsRef.current.openDirections();
      },

      startNavigation(route: RouteModel | null = stateRef.current.R, kind: RouteKind = stateRef.current.sel) {
        /* The navigation view has nothing but the map and its own Exit button, so a
           missing map (MapLibre/WebGL failed to start) would trap the user: refuse
           to start and keep the directions controls on screen. */
        if (!map()?.init()) {
          showToast(copyFor(stateRef.current.lang).mapUnavailable);
          return;
        }
        if (!route || route.placeholder) return;
        if (gpsStatusRef.current !== 'active') startGpsWatch(false);
        startCompassWatch();
        trackUserAction('start_navigation', { route_kind: kind, vehicle: (['moto', 'car', 'tuk', 'walk'] as const)[stateRef.current.mode] ?? 'moto' }, HOME);
        nav.current = { path: pathOf(route[kind]), progress: 0, arrived: false };
        dispatch({ type: 'startNavigation' });
        afterCommit(() => map()?.beginNavigation());
      },

      startCurrentNavigation() {
        commandsRef.current.startNavigation();
      },

      startFromPlace() {
        const ref = stateRef.current.cur ?? DEFAULT_TARGET;
        const destRec = resolveRecord(ref);
        const t = copyFor(stateRef.current.lang);
        if (distanceMeters(HOME, destRec.p) < 60) {
          showToast(startName());
          return;
        }
        if (!map()?.init()) {
          showToast(t.mapUnavailable);
          return;
        }
        /* Request compass permission synchronously inside the user tap gesture (required on iOS Safari). */
        startCompassWatch();
        if (routeDebounceRef.current !== null) {
          window.clearTimeout(routeDebounceRef.current);
          routeDebounceRef.current = null;
        }
        const reqId = ++routeReqRef.current;
        const modeIndex = stateRef.current.mode;
        const vehicle = (['moto', 'car', 'tuk', 'walk'] as const)[modeIndex] ?? 'moto';
        const baseRoute = routeService.buildRoute(ref);
        setStartingNav(true);
        trackUserAction('plan_route', { dest: destRec.n, vehicle }, destRec.p);
        ensureLiveOriginRef.current().then((origin) => {
          if (!mountedRef.current || reqId !== routeReqRef.current) return;
          planLiveRoute({
            origin_lat: origin[0],
            origin_lng: origin[1],
            dest_lat: destRec.p[0],
            dest_lng: destRec.p[1],
            vehicle,
          }).then((liveOptions) => {
            if (!mountedRef.current || reqId !== routeReqRef.current) return;
            setStartingNav(false);
            const finalRoute = mergeLiveRouteRef.current(baseRoute, liveOptions, origin, destRec.p, modeIndex);
            if (finalRoute.placeholder) {
              /* Directions says the route could not load and offers another try. */
              dispatch({ type: 'openDirections', ref, route: finalRoute, wide: viewport.isWide() });
              afterCommit(() => {
                requestAnimationFrame(() => {
                  if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('dir')[1]);
                });
              });
              return;
            }
            const initialKind = routeService.bestKind(finalRoute, finalRoute.availableKinds);
            dispatch({ type: 'openDirections', ref, route: finalRoute, sel: initialKind, wide: viewport.isWide() });
            commandsRef.current.startNavigation(finalRoute, initialKind);
          });
        });
      },

      /** Demo mode only: ends the ride without GPS, so the arrival screens can be shown indoors. */
      simulateArrival() {
        if (!DEMO_MODE || stateRef.current.view !== 'nav') return;
        nav.current.progress = 1;
        nav.current.arrived = true;
        setNavTick((tick) => tick + 1);
      },

      /** The rider always puts the pin on the road. It starts at their own place when GPS knows it. */
      async reportRoad(report: FloodReport): Promise<ReportResult | 'noPlace' | 'cancelled'> {
        const demo = demoOnRef.current;
        const controller = mapController.current;
        let at: LatLng | null = null;
        if (controller?.middle()) {
          const { follow } = stateRef.current;
          dispatch({ type: 'setFollow', follow: false });
          userMovedMapRef.current = true;
          controller.startPin(lastPin.current ?? (hasLiveGpsRef.current ? [HOME[0], HOME[1]] : null));
          setReportStep('pin');
          at = await new Promise<LatLng | null>((resolve) => {
            pinDone.current = resolve;
          });
          pinDone.current = null;
          lastPin.current = at;
          dispatch({ type: 'setFollow', follow });
          setReportStep(null);
          if (!at) return 'cancelled';
        } else {
          /* No map to put a pin on: only an exact GPS point will do. */
          setReportStep('locating');
          const fix = await currentFix();
          setReportStep(null);
          at = fix && fix.accuracyM <= GOOD_FIX_M ? fix.at : null;
          if (!at && !demo) return 'noPlace';
        }
        const result = await deliverReport(report, at, demo, sendFloodReport, setDemoSpot);
        if (result === 'saved') lastPin.current = null;
        return result;
      },
      /** Turning it off removes every simulated report. */
      toggleDemo() {
        setDemoOn(!demoOnRef.current);
        setDemoSpot(null);
        if (stateRef.current.card === 'demo') dispatch({ type: 'closeCard' });
      },
      openDemoCard() {
        dispatch({ type: 'openCard', card: 'demo' });
        userMovedMapRef.current = true;
        afterCommit(() => {
          const card = document.querySelector<HTMLElement>('.street-card');
          const top = topRef.current?.getBoundingClientRect().bottom ?? 0;
          const spot = demoSpotRef.current;
          if (spot) map()?.showAboveCard(spot.at, top, card?.offsetHeight ?? 0);
        });
      },
      addSecondDemoRider: () => setDemoSpot((spot) => spot && withSecondRider(spot, Date.now())),
      usePin: () => pinDone.current?.(mapController.current?.middle() ?? null),
      cancelPin: () => pinDone.current?.(null),

      exitNavigation() {
        nav.current = { path: null, progress: 0, arrived: false };
        dispatch({ type: 'exitNavigation', wide: viewport.isWide() });
        afterCommit(() => {
          requestAnimationFrame(() => {
            if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('dir')[1]);
            map()?.flyRoute(stateRef.current.R);
          });
        });
      },

      back() {
        routeReqRef.current++;
        if (routeDebounceRef.current !== null) {
          window.clearTimeout(routeDebounceRef.current);
          routeDebounceRef.current = null;
        }
        if (routeHoldTimerRef.current !== null) {
          window.clearTimeout(routeHoldTimerRef.current);
          routeHoldTimerRef.current = null;
        }
        setRouteLoading(false);
        setStartingNav(false);
        const { view, cur, searchPurpose, searchReturn, R, dirFromPlace } = stateRef.current;
        if (view === 'nav') {
          commandsRef.current.exitNavigation();
          return;
        }
        dispatch({ type: 'back', wide: viewport.isWide() });
        if (view === 'search' && searchPurpose === 'destination' && searchReturn === 'dir' && cur && R) {
          afterCommit(() => {
            requestAnimationFrame(() => {
              if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('dir')[1]);
              map()?.flyRoute(R);
            });
          });
          return;
        }
        if (view === 'dir' && cur && (cur.kind !== 'p' || dirFromPlace)) {
          /* Leave directions only: back to the place card, on the pin you picked. */
          const pin = resolveRecord(cur).p;
          afterCommit(() => {
            requestAnimationFrame(() => {
              if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('place')[1]);
            });
            map()?.flyTo(pin);
          });
          return;
        }
        afterCommit(() => {
          requestAnimationFrame(() => {
            if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('explore')[0]);
          });
          /* The camera stays where it is: closing a pin's card must not fly to the city centre. */
        });
      },

      openSearch() {
        if (stateRef.current.view === 'nav') return;
        dispatch({ type: 'enterSearch', purpose: 'place', returnTo: 'explore' });
        setFocusSearchTick((tick) => tick + 1);
      },

      openDestinationSearch() {
        const returnTo = stateRef.current.view === 'dir' ? 'dir' : 'explore';
        dispatch({ type: 'enterSearch', purpose: 'destination', returnTo });
        setFocusSearchTick((tick) => tick + 1);
      },

      setQuery: (query: string) => dispatch({ type: 'setQuery', query }),

      searchFocused() {
        if (stateRef.current.view !== 'search') {
          dispatch({ type: 'enterSearch', purpose: 'place', returnTo: 'explore' });
        }
      },

      selectCategory(index: number) {
        const closing = stateRef.current.cat === index;
        const t = copyFor(stateRef.current.lang);
        trackUserAction('select_category', { index, label: t.chips[index] ?? '' }, HOME);
        dispatch({ type: 'selectCategory', index, wide: viewport.isWide() });
        if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('explore')[closing ? 0 : 1]);
      },

      selectRoute(kind: RouteKind) {
        trackUserAction('select_route', { kind }, HOME);
        dispatch({ type: 'setRoute', kind });
      },

      selectMode(mode: number) {
        if (mode === stateRef.current.mode) return;
        trackUserAction('switch_vehicle', { vehicle: (['moto', 'car', 'tuk', 'walk'] as const)[mode] ?? 'moto' }, HOME);
        dispatch({ type: 'setMode', mode });
        if (stateRef.current.view === 'dir' && stateRef.current.cur) {
          const ref = stateRef.current.cur;
          const baseRoute = stateRef.current.R ?? routeService.buildRoute(ref);
          scheduleLiveRouteFnRef.current(ref, baseRoute, mode, { debounceMs: 220, holdMs: 1800 });
        }
      },

      toggleLayer(name: LayerName) {
        trackUserAction('toggle_layer', { layer: name, next: !stateRef.current.lay[name] }, HOME);
        dispatch({ type: 'toggleLayer', name });
      },

      toggleLayerPanel() {
        if (!stateRef.current.showLay) setAccountMode(null);
        dispatch({ type: 'toggleLayerPanel' });
      },

      closeLayerPanel: () => dispatch({ type: 'closeLayerPanel' }),

      closeCard: () => dispatch({ type: 'closeCard' }),

      /** A street picked in the search list: show it on the map with its card. */
      openStreet(index: number) {
        const current = reportsRef.current;
        if (current.status !== 'ok') return;
        const longest = [...current.streets[index].parts].sort((a, b) => b.length - a.length)[0];
        if (!stateRef.current.lay.reported) dispatch({ type: 'toggleLayer', name: 'reported' });
        dispatch({ type: 'openCard', card: index });
        userMovedMapRef.current = true;
        afterCommit(() => map()?.flyTo(longest[Math.floor(longest.length / 2)]));
      },

      toggleLayersShortcut() {
        const { view, showLay } = stateRef.current;
        if (view !== 'nav' && view !== 'search') {
          if (!showLay) setAccountMode(null);
          dispatch({ type: 'toggleLayerPanel' });
        }
      },

      toggleSaved() {
        const { cur, saved } = stateRef.current;
        if (!cur) return;
        dispatch({ type: 'toggleSaved' });
        showToast(saved[cur.kind + cur.i] ? '—' : copyFor(stateRef.current.lang).saved);
      },

      recenter: () => dispatch({ type: 'setFollow', follow: true }),

      toggleLanguage() {
        const next: Lang = stateRef.current.lang === 'en' ? 'km' : 'en';
        setPreference('lang', next);
        dispatch({ type: 'toggleLanguage' });
      },

      toggleDrawer() {
        dispatch({ type: 'setDrawer', open: !stateRef.current.drawerOpen });
        const { view, cur, R } = stateRef.current;
        afterCommit(() => {
          if (view === 'place' && cur) map()?.flyTo(resolveRecord(cur).p);
          else if (view === 'dir' && R) map()?.flyRoute(R);
        });
      },

      goHome() {
        routeReqRef.current++;
        if (routeDebounceRef.current !== null) {
          window.clearTimeout(routeDebounceRef.current);
          routeDebounceRef.current = null;
        }
        if (routeHoldTimerRef.current !== null) {
          window.clearTimeout(routeHoldTimerRef.current);
          routeHoldTimerRef.current = null;
        }
        nav.current = { path: null, progress: 0, arrived: false };
        setRouteLoading(false);
        setStartingNav(false);
        setAccountMode(null);
        dispatch({ type: 'goHome' });
        afterCommit(() => {
          requestAnimationFrame(() => {
            if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('explore')[0]);
          });
          map()?.home(false, HOME);
        });
        startGpsWatch(true);
      },

      locate() {
        const current = locateModeRef.current;
        if (current === 'idle') {
          trackUserAction('locate_pressed', { mode: 'locate' }, HOME);
          startGpsWatch(true, true);
          startCompassWatch();
          map()?.flyTo(HOME, 0.85);
          setLocateMode('located');
        } else if (current === 'located') {
          trackUserAction('locate_pressed', { mode: 'compass' }, HOME);
          startCompassWatch();
          map()?.enterCompass(LIVE_HEADING.deg ?? 0);
          setLocateMode('compass');
        } else {
          trackUserAction('locate_pressed', { mode: 'north' }, HOME);
          map()?.resetNorth();
          setLocateMode('located');
        }
      },

      share() {
        const { cur } = stateRef.current;
        if (!cur) return;
        const text = `${nameOf(resolveRecord(cur))} · Chrok`;
        navigator.clipboard?.writeText(text).then(
          () => showToast(copyFor(stateRef.current.lang).copied),
          () => showToast(text),
        );
      },

      resetCompass: () => map()?.resetCompass(),
      toggleTheme: toggleThemeAction,
      setThemeMode(mode: ThemePref) {
        trackUserAction('set_theme_mode', { mode }, HOME);
        setThemeModeAction(mode);
      },
      setMapStyle(next: MapStyleId) {
        trackUserAction('set_map_style', { style: next }, HOME);
        setMapStyleAction(next);
      },
      setLiquidGlassLevel(level: number) {
        setGlassLevelAction(level);
      },
      toggleLiquidGlass() {
        trackUserAction('toggle_liquid_glass', { next: !liquidGlassEnabledRef.current }, HOME);
        toggleGlassAction();
      },
      toggleAccountMenu(trigger: 'hover' | 'press') {
        if (stateRef.current.showLay) dispatch({ type: 'closeLayerPanel' });
        setAccountMode((mode) => trigger === 'hover' ? mode ?? 'hover' : mode === 'press' ? null : 'press');
      },
      openSaved(kind: SavedKind) {
        const ref = savedPinRef.current(kind);
        if (ref) commandsRef.current.openDirections(ref);
      },

      addSaved(kind: SavedKind) {
        dispatch({ type: 'enterSearch', purpose: kind, returnTo: 'explore' });
        setFocusSearchTick((tick) => tick + 1);
      },

      removeSaved(kind: SavedKind) {
        const next: SavedPlaces = { ...savedRef.current };
        delete next[kind];
        writeSavedPlaces(next);
        setSavedPlaces(next);
      },

      /** A search result picked while choosing Home or Work. */
      saveSearchedPlace(ref: Ref) {
        const kind = stateRef.current.searchPurpose;
        if (kind !== 'home' && kind !== 'work' && kind !== 'school') return;
        const rec = resolveRecord(ref);
        const next: SavedPlaces = { ...savedRef.current, [kind]: { n: rec.n, k: rec.k, p: [rec.p[0], rec.p[1]] } };
        writeSavedPlaces(next);
        setSavedPlaces(next);
        const t = copyFor(stateRef.current.lang);
        showToast({ home: t.homeSaved, work: t.workSaved, school: t.schoolSaved }[kind]);
        dispatch({ type: 'goHome' });
        afterCommit(() => {
          requestAnimationFrame(() => {
            if (!viewport.isWide()) sheet.setHeight(sheet.snapPoints('explore')[0]);
          });
        });
      },

      closeAccountMenu(restoreFocus = false) {
        setAccountMode(null);
        if (restoreFocus) queueMicrotask(() => profileButtonRef.current?.focus());
      },
      closeAccount() {
        setAccountMode(null);
      },
      async logout() {
        const ok = await authService.signOut();
        if (ok) setAccountMode(null);
        return ok;
      },
    }),
    [
      nameOf,
      routeService,
      sheet,
      showToast,
      startCompassWatch,
      startGpsWatch,
      viewport,
      setThemeModeAction,
      toggleThemeAction,
      setMapStyleAction,
      setGlassLevelAction,
      toggleGlassAction,
    ],
  );

  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  toggleDrawerRef.current = commands.toggleDrawer;

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const isTyping = (element: Element | null) =>
      Boolean(element) &&
      (element!.tagName === 'INPUT' ||
        element!.tagName === 'TEXTAREA' ||
        element!.tagName === 'SELECT' ||
        (element as HTMLElement).isContentEditable);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || appRef.current?.closest('[inert]')) return;
      const current = commandsRef.current;
      const live = stateRef.current;
      if (event.key === 'Escape') {
        const menu = document.getElementById('profileMenu');
        if (menu && !menu.hidden) {
          event.preventDefault();
          current.closeAccountMenu(true);
          return;
        }
        const active = document.activeElement;
        if (isTyping(active)) {
          event.preventDefault();
          (active as HTMLElement).blur();
          return;
        }
        if (live.showLay) {
          event.preventDefault();
          current.closeLayerPanel();
          return;
        }
        if (live.view !== 'explore') {
          event.preventDefault();
          current.back();
        }
        return;
      }
      if (isTyping(document.activeElement)) return;
      if (event.key === '/') {
        event.preventDefault();
        current.openSearch();
      } else if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        current.toggleTheme();
      } else if (event.key === 'l' || event.key === 'L') {
        event.preventDefault();
        current.toggleLayersShortcut();
      }
    };
    addEventListener('keydown', onKeyDown);
    return () => removeEventListener('keydown', onKeyDown);
  }, []);

  const syncPlaceLabels = useCallback((labels: PlaceLabels, open: (label: PlaceLabel) => void) => {
    mapController.current?.syncPlaceLabels(labels, open);
  }, []);

  return {
    accountMode,
    syncPlaceLabels,
    accountOpen: accountMode !== null,
    home: { saved: savedPlaces },
    rain,
    rainForecast,
    floodSim,
    reports,
    live,
    liveNear,
    demoOn,
    demoSpot,
    reportStep,
    nearby,
    refreshReports,
    areaStatus: { districts: districts.status, lostWater: lostWater.status },
    appRef,
    commands,
    dirTopRef,
    gpsStatus,
    liquidGlass,
    localeContext,
    locateMode,
    mapElementRef,
    mapFailed,
    mapStyle,
    nav,
    navTick,
    profileButtonRef,
    routeLoading,
    searchRef,
    sheet,
    startingNav,
    state,
    theme,
    toast,
    topRef,
    viewContext,
    viewport,
  };
}
