import type { AppState, Lang, LayerName, Ref, RouteKind, RouteModel } from '../../types';

export function createInitialState(lang: Lang, defaultDrawerOpen = false): AppState {
  return {
    lang,
    T: 0,
    mode: 0,
    view: 'explore',
    cat: -1,
    cur: null,
    sel: 'dry',
    selPicked: false,
    R: null,
    follow: true,
    saved: {},
    alertsOn: {},
    lay: { flood: true, radar: true, places: true, shelters: true, b3d: true, traffic: false },
    showLay: false,
    drawerOpen: defaultDrawerOpen,
    query: '',
    searchPurpose: 'place',
    searchReturn: 'explore',
    dirFromPlace: false,
  };
}

export type Action =
  | { type: 'toggleLanguage' }
  | { type: 'setStep'; step: number }
  | { type: 'selectCategory'; index: number; wide: boolean }
  | { type: 'setRoute'; kind: RouteKind; auto?: boolean }
  | { type: 'setMode'; mode: number }
  | { type: 'toggleLayer'; name: LayerName }
  | { type: 'toggleLayerPanel' }
  | { type: 'closeLayerPanel' }
  | { type: 'setDrawer'; open: boolean }
  | { type: 'openPlace'; ref: Ref; wide: boolean }
  | { type: 'openDirections'; ref: Ref; route: RouteModel; sel?: RouteKind; wide: boolean }
  | { type: 'openLeave'; ref: Ref; route: RouteModel; wide: boolean }
  | { type: 'setLeaveRoute'; route: RouteModel; sel: RouteKind }
  | { type: 'updateRoute'; route: RouteModel }
  | { type: 'updateNavRoute'; route: RouteModel }
  | { type: 'startNavigation' }
  | { type: 'exitNavigation'; wide: boolean }
  | { type: 'back'; wide: boolean }
  | { type: 'goHome' }
  | { type: 'enterSearch'; purpose: AppState['searchPurpose']; returnTo: AppState['searchReturn'] }
  | { type: 'setQuery'; query: string }
  | { type: 'toggleSaved' }
  | { type: 'toggleAlert' }
  | { type: 'setFollow'; follow: boolean };

/** How many Back presses the current view needs to reach the home map. Mirrors the 'back' action below. */
export function backDepth(state: AppState): number {
  const directions = state.cur && (state.cur.kind !== 'p' || state.dirFromPlace) ? 2 : 1;
  switch (state.view) {
    case 'explore':
      return 0;
    case 'dir':
      return directions;
    case 'nav':
      return directions + 1;
    case 'leave':
      return 2;
    case 'search':
      return state.searchPurpose === 'destination' && state.searchReturn === 'dir' && state.cur && state.R ? directions + 1 : 1;
    default:
      return 1;
  }
}

const openDrawerIfWide = (state: AppState, wide: boolean): boolean => (wide ? true : state.drawerOpen);

function apply(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'toggleLanguage':
      return { ...state, lang: state.lang === 'en' ? 'km' : 'en' };
    case 'setStep':
      return { ...state, T: action.step };
    case 'selectCategory':
      return {
        ...state,
        cat: state.cat === action.index ? -1 : action.index,
        drawerOpen: openDrawerIfWide(state, action.wide),
      };
    case 'setRoute':
      return { ...state, sel: action.kind, selPicked: action.auto ? state.selPicked : true };
    case 'setMode':
      /* A new vehicle gets new routes: the best one is chosen again. */
      return { ...state, mode: action.mode, selPicked: false };
    case 'toggleLayer':
      return { ...state, lay: { ...state.lay, [action.name]: !state.lay[action.name] } };
    case 'toggleLayerPanel':
      return { ...state, showLay: !state.showLay };
    case 'closeLayerPanel':
      return { ...state, showLay: false };
    case 'setDrawer':
      return { ...state, drawerOpen: action.open };
    case 'openPlace':
      return {
        ...state,
        cur: action.ref,
        view: 'place',
        searchPurpose: 'place',
        searchReturn: 'explore',
        showLay: false,
        drawerOpen: openDrawerIfWide(state, action.wide),
      };
    case 'openDirections': {
      const kinds = action.route.availableKinds;
      const sel = action.sel ?? (kinds.includes('dry') ? 'dry' : (kinds[0] ?? 'dry'));
      return {
        ...state,
        cur: action.ref,
        R: action.route,
        sel,
        selPicked: Boolean(action.sel),
        view: 'dir',
        searchPurpose: 'place',
        searchReturn: 'explore',
        /* Re-planning inside directions keeps where it came from. */
        dirFromPlace: state.view === 'dir' ? state.dirFromPlace : state.view === 'place',
        showLay: false,
        drawerOpen: openDrawerIfWide(state, action.wide),
      };
    }
    case 'openLeave':
      /* "When to leave" compares Now, +15 and +30 min, so the map shows one of those steps. */
      return {
        ...state,
        cur: action.ref,
        R: action.route,
        sel: 'dry',
        selPicked: false,
        T: Math.min(2, state.T),
        view: 'leave',
        query: '',
        searchPurpose: 'place',
        searchReturn: 'explore',
        showLay: false,
        drawerOpen: openDrawerIfWide(state, action.wide),
      };
    case 'setLeaveRoute':
      return state.view === 'leave' ? { ...state, R: action.route, sel: action.sel } : state;
    case 'updateRoute': {
      if (state.view !== 'dir') return state;
      const kinds = action.route.availableKinds;
      const sel = kinds.includes(state.sel) ? state.sel : (kinds[0] ?? 'dry');
      return { ...state, R: action.route, sel };
    }
    case 'updateNavRoute':
      return state.view === 'nav' ? { ...state, R: action.route } : state;
    case 'startNavigation':
      return { ...state, view: 'nav', follow: true };
    case 'exitNavigation':
      return { ...state, view: 'dir', follow: true, drawerOpen: openDrawerIfWide(state, action.wide) };
    case 'back': {
      const drawerOpen = openDrawerIfWide(state, action.wide);
      if (state.view === 'nav') return { ...state, view: 'dir', follow: true, drawerOpen };
      /* "When to leave" goes back to the destination search. */
      if (state.view === 'leave') {
        return { ...state, view: 'search', cur: null, R: null, query: '', searchPurpose: 'destination', searchReturn: 'explore', drawerOpen };
      }
      if (state.view === 'search' && state.searchPurpose === 'destination' && state.searchReturn === 'dir' && state.cur && state.R) {
        return { ...state, view: 'dir', query: '', searchPurpose: 'place', searchReturn: 'explore', drawerOpen };
      }
      if (state.view === 'dir' && state.cur && (state.cur.kind !== 'p' || state.dirFromPlace)) return { ...state, view: 'place', drawerOpen };
      return {
        ...state,
        view: 'explore',
        cur: null,
        R: null,
        query: '',
        searchPurpose: 'place',
        searchReturn: 'explore',
        drawerOpen,
      };
    }
    case 'goHome':
      return {
        ...state,
        view: 'explore',
        cat: -1,
        cur: null,
        R: null,
        query: '',
        searchPurpose: 'place',
        searchReturn: 'explore',
        showLay: false,
      };
    case 'enterSearch':
      return state.view === 'nav'
        ? state
        : { ...state, view: 'search', query: '', searchPurpose: action.purpose, searchReturn: action.returnTo };
    case 'setQuery':
      return { ...state, view: 'search', query: action.query };
    case 'toggleSaved': {
      if (!state.cur) return state;
      const key = state.cur.kind + state.cur.i;
      return { ...state, saved: { ...state.saved, [key]: !state.saved[key] } };
    }
    case 'toggleAlert': {
      if (!state.cur) return state;
      return { ...state, alertsOn: { ...state.alertsOn, [state.cur.i]: !state.alertsOn[state.cur.i] } };
    }
    case 'setFollow':
      return { ...state, follow: action.follow };
    default:
      return state;
  }
}

/** Search and navigation hide the layer button, so an open panel would have no way to close. */
export function reducer(state: AppState, action: Action): AppState {
  const next = apply(state, action);
  return (next.view === 'search' || next.view === 'nav') && next.showLay ? { ...next, showLay: false } : next;
}
