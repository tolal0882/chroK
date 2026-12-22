import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import maplibreCss from 'maplibre-gl/dist/maplibre-gl.css?inline';
import tokensCss from '../../styles/tokens.css?inline';
import baseCss from '../../styles/base.css?inline';
import dashboardCss from '../../styles/dashboard.css?inline';
import responsiveCss from '../../styles/responsive.css?inline';
import settingsCss from '../../styles/settings.css?inline';
import { applyGlassLevel } from '../../hooks/useLiquidGlass';
import { useBackButton } from '../../hooks/useBackButton';
import { useTelegramSignIn } from '../../hooks/useTelegramSignIn';
import { placeLabelKey, type PlaceLabel, type PlaceLabelDetails } from '../../lib/placeLabels';
import { usePlaceLabels } from '../../hooks/usePlaceLabels';
import { authRequest } from '../../services/adapters/apiAuth';
import { setCustomPin } from '../../services/floodData';
import type { LatLng, PlaceRecord } from '../../types';
import { STORM_TINT } from '../../lib/floodRisk';
import { closeTelegramMiniApp, isTelegramMiniApp, notifyTelegramMapReady, telegramInsetsChanged, telegramMiniAppData } from '../../lib/platform/telegramMiniApp';
import type { Session } from '../../services/session';
import type { AccountProfile } from '../../services/authTypes';
import { TelegramMiniAppConsent } from '../LoginPage/components/Accounts';
import { AccountConfirmation } from './components/AccountConfirmation';
import { DEMO_MODE } from '../../config';
import { ArrivalPanel } from './components/ArrivalPanel';
import { DirectionsPanel } from './components/DirectionsPanel';
import { ForecastPanel } from './components/ForecastPanel';
import { LeavePanel } from './components/LeavePanel';
import { TooDeepDialog } from './components/TooDeepDialog';
import { MapControls } from './components/MapControls';
import { NavHud } from './components/NavHud';
import { PlacePanel } from './components/PlacePanel';
import { PlaceLabelDialog } from './components/PlaceLabelDialog';
import { PlaceScheduleDialog } from './components/PlaceScheduleDialog';
import { SearchResults } from './components/SearchResults';
import { SettingsPage } from './components/SettingsPage';
import { Sheet } from './components/Sheet';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { backDepth } from './state';
import { useDashboard } from './useDashboard';
import { LocaleProvider, ViewProvider } from './ViewContext';

const MAP_PAGE_STYLES = [maplibreCss, tokensCss, baseCss, dashboardCss, responsiveCss, settingsCss].join('\n');

interface MapPageProps {
  session: Session | null;
  account: AccountProfile | null;
  onRefreshAccount: () => Promise<void>;
  onUpdateAccount: (profile: AccountProfile) => void;
  restoringSession: boolean;
  onOpenLogin: () => void;
  loginOpen: boolean;
  onCloseLogin: () => void;
}

/** The main app: a full-bleed 3D flood map with a search bar, panels and navigation. */
export function MapPage({ session, account, onRefreshAccount, onUpdateAccount, restoringSession, onOpenLogin, loginOpen, onCloseLogin }: MapPageProps) {
  const dash = useDashboard();

  const { state, commands, sheet, viewport } = dash;
  const { view } = state;
  const { copy } = dash.localeContext;
  const { labels: placeLabels, change: changePlaceLabel } = usePlaceLabels(session);
  const [pickTicket] = useState(() => isTelegramMiniApp() ? new URLSearchParams(location.search).get('pickReminder') : null);
  const [pickStatus, setPickStatus] = useState('');
  const [sendingPick, setSendingPick] = useState(false);
  const [picked, setPicked] = useState(false);
  const [placeAction, setPlaceAction] = useState<
    { kind: 'label'; point: LatLng; name: string } | { kind: 'reminder'; record: PlaceRecord } | null
  >(null);
  const locale = useMemo(() => ({
    ...dash.localeContext,
    nameOf: (record: PlaceRecord) => placeLabels[placeLabelKey(record.p)]?.label || dash.localeContext.nameOf(record),
  }), [dash.localeContext, placeLabels]);
  const viewContext = useMemo(() => ({ ...dash.viewContext, nameOf: locale.nameOf }), [dash.viewContext, locale.nameOf]);

  const savePlaceLabel = async (point: LatLng, name: string, details: PlaceLabelDetails | null) => {
    const saved = await changePlaceLabel(point, details ? { ...details, point, name: name.slice(0, 160) } : null);
    if (saved) setPlaceAction(null);
    return saved;
  };
  const openLabel = useCallback((place: PlaceLabel) => {
    commands.openPlace(setCustomPin(place.point, place.name));
  }, [commands]);
  const editLabel = useCallback((place: PlaceLabel) => {
    setPlaceAction({ kind: 'label', point: place.point, name: place.name });
  }, []);
  const syncPlaceLabels = dash.syncPlaceLabels;
  useEffect(() => {
    syncPlaceLabels(placeLabels, editLabel);
  }, [placeLabels, editLabel, syncPlaceLabels]);

  const openReminder = async (record: PlaceRecord) => {
    if (!pickTicket) {
      setPlaceAction({ kind: 'reminder', record });
      return;
    }
    if (sendingPick || picked) return;
    setSendingPick(true);
    setPickStatus('');
    const result = await authRequest('telegram/reminders/pick', {
      ticket: pickTicket, init_data: telegramMiniAppData(),
      point: record.p, name: locale.nameOf(record).slice(0, 120),
    });
    setSendingPick(false);
    if (!result.ok) {
      setPickStatus(copy.botPickError);
      return;
    }
    setPicked(true);
    setPickStatus(copy.botPickDone);
    if (result.botPrompted) closeTelegramMiniApp();
  };
  const telegramSignIn = useTelegramSignIn(state.lang, restoringSession, onOpenLogin, dash.toast.show);

  useEffect(() => {
    document.title = 'Chrok · Waterline';
    notifyTelegramMapReady();
  }, []);

  useEffect(() => {
    if (!document.documentElement.dataset.theme) {
      document.documentElement.dataset.theme = dash.theme.theme;
    }
    applyGlassLevel(dash.liquidGlass.level);
  }, [dash.theme.theme, dash.liquidGlass.level]);

  useEffect(() => {
    document.getElementById('pane')?.scrollTo(0, 0);
  }, [view, state.cur]);
  const searching = view === 'search';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const settingsInSidebar = settingsOpen && viewport.wide;
  const navigating = view === 'nav';
  /* The ride keeps its progress in a ref; navTick re-renders this page when it ends. */
  const arrived = navigating && dash.nav.current.arrived;
  const closeSettings = () => {
    setSettingsOpen(false);
    commands.closeAccountMenu(true);
  };

  /* Whatever is open on top of the view, topmost first: Back closes these before it changes the view. */
  const overlays: [open: boolean, close: () => void][] = [
    [loginOpen, onCloseLogin],
    [confirmLogout, () => setConfirmLogout(false)],
    [placeAction !== null, () => setPlaceAction(null)],
    [view === 'dir' && Boolean(dash.tooDeep), commands.closeTooDeep],
    [arrived, commands.goHome],
    [settingsOpen, closeSettings],
    [state.showLay, commands.closeLayerPanel],
    [dash.accountMode === 'press', commands.closeAccount],
  ];
  const openOverlays = overlays.filter(([open]) => open);
  useBackButton(backDepth(state) + openOverlays.length, loginOpen, () => (openOverlays[0]?.[1] ?? commands.back)());

  /* Phone: while the settings menu is open, lower the sheet just below it so they never overlap.
     Only the drawn height changes; the sheet's saved height comes back when the menu closes. */
  const [menuPush, setMenuPush] = useState(0);
  useLayoutEffect(() => {
    const menu = document.getElementById('profileMenu');
    const app = dash.appRef.current;
    if (!dash.accountOpen || viewport.wide || !menu || !app) {
      setMenuPush(0);
      return undefined;
    }
    const measure = () => {
      const sheetTop = app.getBoundingClientRect().bottom - sheet.sheetPx;
      const overlap = Math.ceil(menu.getBoundingClientRect().bottom + 12 - sheetTop);
      setMenuPush(Math.min(sheet.sheetPx, Math.max(0, overlap)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(menu);
    window.addEventListener(telegramInsetsChanged, measure);
    return () => {
      observer.disconnect();
      window.removeEventListener(telegramInsetsChanged, measure);
    };
  }, [dash.accountOpen, dash.appRef, viewport.wide, sheet.sheetPx]);

  const appStyle = useMemo(
    () => ({ ...viewport.cssVars, '--sheetH': `${sheet.sheetPx - menuPush}px` }) as CSSProperties,
    [viewport.cssVars, sheet.sheetPx, menuPush],
  );

  return (
    <LocaleProvider value={locale}>
      <ViewProvider value={viewContext}>
        {/* The login page has its own stylesheet with clashing rules, so each page owns its CSS while mounted. */}
        <style>{MAP_PAGE_STYLES}</style>
        <div
          className={`app${sheet.dragging ? ' sheet-dragging' : ''}`}
          id="app"
          ref={dash.appRef}
          style={appStyle}
          data-drawer={state.drawerOpen ? 'open' : 'closed'}
          data-view={view}
          data-menu-push={menuPush > 0 ? 'true' : undefined}
          data-settings={settingsOpen ? (settingsInSidebar ? 'sidebar' : 'page') : undefined}
          onKeyDown={(event) => {
            if (settingsInSidebar && event.key === 'Escape') {
              event.preventDefault();
              closeSettings();
            }
          }}
        >
          <div
            id="map"
            ref={dash.mapElementRef}
            role="application"
            aria-label="Interactive 3D map of Phnom Penh with flood hotspots, shelters, landmarks and routes. Drag to pan, right-drag or two-finger drag to tilt and rotate, pinch to zoom, tap a marker to open it."
          />
          <div id="stormTint" aria-hidden="true" style={{ opacity: STORM_TINT[state.T] }} />

          <TopBar
            view={view}
            lang={state.lang}
            query={state.query}
            searchPurpose={state.searchPurpose}
            cur={state.cur}
            route={view === 'dir' ? state.R : null}
            dirMode={view === 'dir' ? state.mode : 0}
            topRef={dash.topRef}
            dirTopRef={dash.dirTopRef}
            searchRef={dash.searchRef}
            profileButtonRef={dash.profileButtonRef}
            accountMode={dash.accountMode}
            wide={viewport.wide}
            settingsInSidebar={settingsInSidebar}
            session={session}
            account={account}
            themePref={dash.theme.pref}
            onBack={commands.back}
            onGoHome={() => {
              if (settingsInSidebar) closeSettings();
              commands.goHome();
            }}
            onSearchFocus={commands.searchFocused}
            onQueryChange={commands.setQuery}
            onToggleLanguage={commands.toggleLanguage}
            onSelectThemeMode={commands.setThemeMode}
            onOpenSettings={() => {
              commands.closeAccount();
              if (session?.mode === 'user') void onRefreshAccount();
              setSettingsOpen(true);
            }}
            onCloseSettings={closeSettings}
            onToggleAccount={commands.toggleAccountMenu}
            onCloseAccount={commands.closeAccount}
            onOpenLogin={telegramSignIn.signIn}
            inlineLogin={telegramSignIn.direct}
            loginPendingLabel={telegramSignIn.pendingLabel}
            loginError={telegramSignIn.error}
            onLogout={() => {
              commands.closeAccount();
              setConfirmLogout(true);
            }}
            onSelectMode={commands.selectMode}
            onEditDestination={commands.openDestinationSearch}
          />

          <SearchResults
            open={searching && !settingsOpen}
            wide={viewport.wide}
            query={state.query}
            purpose={state.searchPurpose}
            onOpen={
              state.searchPurpose === 'destination'
                ? state.searchReturn === 'dir'
                  ? commands.openDirections
                  : commands.openLeave
                : state.searchPurpose === 'home' || state.searchPurpose === 'work' || state.searchPurpose === 'school'
                  ? commands.saveSearchedPlace
                  : commands.openPlace
            }
            saved={dash.home.saved}
            onOpenSaved={commands.openSaved}
            onAddSaved={commands.addSaved}
          />

          <MapControls
            hidden={searching || navigating}
            showLay={state.showLay}
            lay={state.lay}
            wide={viewport.wide}
            hideFabs={sheet.hideFabs}
            mapFailed={dash.mapFailed}
            locateMode={dash.locateMode}
            onToggleLayerPanel={commands.toggleLayerPanel}
            onToggleLayer={commands.toggleLayer}
            onLocate={commands.locate}
          />

          <Sheet
            hidden={searching || navigating}
            dragging={sheet.dragging}
            compact={sheet.isCompact}
            drawerOpen={state.drawerOpen}
            handleProps={sheet.handleProps}
            onToggleDrawer={commands.toggleDrawer}
          >
            {view === 'explore' && (
              <ForecastPanel
                header={dash.home.answer.header}
                homeRouteDry={dash.forecast.homeRouteDry}
                updatedAt={dash.home.updatedAt}
                big={dash.forecast.big}
                wide={viewport.wide}
                busy={state.showLay || dash.accountOpen}
                onToggleBig={commands.toggleForecastBig}
                onSelectStep={commands.selectPanelStep}
                onPreload={commands.preloadStep}
                onWhereTo={commands.openDestinationSearch}
              />
            )}
            {view === 'leave' && state.cur && (
              <LeavePanel
                options={dash.leave.options}
                updatedAt={dash.home.updatedAt}
                onPick={commands.selectPanelStep}
                onView={commands.viewLeaveRoute}
              />
            )}
            {view === 'place' && state.cur && (
              <PlacePanel
                target={state.cur}
                saved={state.saved}
                alertsOn={state.alertsOn}
                starting={dash.startingNav}
                onDirections={commands.openDefaultDirections}
                onStart={commands.startFromPlace}
                onSave={commands.toggleSaved}
                onAlert={commands.toggleAlert}
                onShare={commands.share}
                label={placeLabels[placeLabelKey(locale.resolve(state.cur).p)]}
                onLabel={(record) => {
                  const existing = placeLabels[placeLabelKey(record.p)];
                  setPlaceAction({ kind: 'label', point: existing?.point ?? record.p,
                    name: existing?.name ?? dash.localeContext.nameOf(record) });
                }}
                onReminder={(record) => void openReminder(record)}
                reminderLabel={pickTicket ? copy.botPickSelect : undefined}
                reminderDisabled={sendingPick || picked}
                onSelectStep={commands.selectPanelStep}
                onSelectMode={commands.selectMode}
              />
            )}
            {view === 'dir' && state.R && (
              <DirectionsPanel
                route={state.R}
                selected={state.sel}
                loading={dash.routeLoading}
                updatedAt={dash.home.updatedAt}
                onSelectRoute={commands.selectRoute}
                onSelectStep={commands.selectPanelStep}
                onStart={commands.startCurrentNavigation}
                onRetry={commands.retryDirections}
              />
            )}
          </Sheet>

          <TooDeepDialog
            open={view === 'dir' && Boolean(dash.tooDeep)}
            depthCm={dash.tooDeep?.cm ?? 0}
            spot={dash.tooDeep?.spot ?? null}
            onBack={commands.closeTooDeep}
            onGo={commands.rideAnyway}
          />

          {settingsOpen && (
            <SettingsPage
              inSidebar={settingsInSidebar}
              session={session}
              account={account}
              onRefreshAccount={onRefreshAccount}
              onUpdateAccount={onUpdateAccount}
              themePref={dash.theme.pref}
              mapStyle={dash.mapStyle.style}
              glassLevel={dash.liquidGlass.level}
              places={dash.home.saved}
              starred={state.saved}
              onSelectLanguage={(next) => next !== state.lang && commands.toggleLanguage()}
              onSelectTheme={commands.setThemeMode}
              onSelectMapStyle={commands.setMapStyle}
              onChangeGlass={commands.setLiquidGlassLevel}
              onOpenLogin={telegramSignIn.signIn}
              loginPendingLabel={telegramSignIn.pendingLabel}
              loginError={telegramSignIn.error}
              onOpenPlace={commands.openPlace}
              onChangePlace={commands.addSaved}
              onRemovePlace={commands.removeSaved}
              placeLabels={placeLabels}
              onOpenLabel={openLabel}
              onEditLabel={editLabel}
              onClose={closeSettings}
            />
          )}

          {placeAction?.kind === 'label' && (
            <PlaceLabelDialog name={placeAction.name}
              label={placeLabels[placeLabelKey(placeAction.point)]}
              onSave={(details) => savePlaceLabel(placeAction.point, placeAction.name, details)}
              onClose={() => setPlaceAction(null)} />
          )}
          {placeAction?.kind === 'reminder' && (
            <PlaceScheduleDialog destination={locale.nameOf(placeAction.record)}
              places={dash.home.saved} member={session?.mode === 'user'} account={account}
              onClose={() => setPlaceAction(null)}
              onSignIn={() => {
                setPlaceAction(null);
                void telegramSignIn.signIn();
              }}
              onLinked={(profile) => profile ? onUpdateAccount(profile) : void onRefreshAccount()}
              onScheduled={() => {
                setPlaceAction(null);
                dash.toast.show(copy.reminderSaved);
              }} />
          )}

          {pickTicket && (
            <div className="bot-place-hint glass" role="status">
              {pickStatus || (sendingPick ? copy.accountUpdating : copy.botPickHint)}
              {picked && (
                <button type="button" className="set-act" onClick={closeTelegramMiniApp}>{copy.botPickReturn}</button>
              )}
            </div>
          )}

          {!session && telegramSignIn.needsConsent && (
            <TelegramMiniAppConsent lang={state.lang} close={telegramSignIn.dismissConsent} onConfirm={telegramSignIn.register} />
          )}

          {confirmLogout && (
            <AccountConfirmation
              glass
              title={copy.logoutTitle}
              description={copy.logoutDescription}
              confirmLabel={copy.logout}
              onClose={() => {
                setConfirmLogout(false);
                commands.closeAccountMenu(true);
              }}
              onConfirm={async () => (await commands.logout()) ? null : copy.logoutFailed}
            />
          )}

          <NavHud
            active={navigating}
            route={navigating ? state.R : null}
            cur={navigating ? state.cur : null}
            sel={state.sel}
            mode={state.mode}
            follow={state.follow}
            nav={dash.nav}
            tick={navigating ? dash.navTick : 0}
            onExit={commands.exitNavigation}
            onSimulateArrival={DEMO_MODE ? commands.simulateArrival : undefined}
            onRecenter={commands.recenter}
          />
          {arrived && state.cur && state.R && (
            <ArrivalPanel
              place={locale.nameOf(locale.resolve(state.cur))}
              minutes={viewContext.eta(state.R, state.sel)}
              km={state.sel === 'fast' ? state.R.fk : state.sel === 'alt' ? state.R.ak : state.R.dk}
              onReport={commands.reportRoad}
              onDone={commands.goHome}
            />
          )}
          <Toast message={dash.toast.message} hidden={dash.toast.hidden} visible={dash.toast.visible} />
        </div>
      </ViewProvider>
    </LocaleProvider>
  );
}
