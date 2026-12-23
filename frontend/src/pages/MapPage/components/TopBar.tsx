import { memo, useCallback, useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { Icon } from '../../../components/Icon';
import type { IconName } from '../../../components/icons';
import type { ThemePref } from '../../../hooks/useTheme';
import { MAP_ATTRIBUTION } from '../../../lib/map/constants';
import type { Session } from '../../../services/session';
import type { AccountProfile } from '../../../services/authTypes';
import type { AppState, Lang, Ref, RouteKind, RouteModel, View } from '../../../types';
import { useLocale, useView } from '../ViewContext';

const ATTRIBUTION_HTML = { __html: MAP_ATTRIBUTION };
const MODE_ICONS: IconName[] = ['moto', 'car', 'tuk', 'walk'];
const THEME_MODES: { id: ThemePref; key: 'themeSystem' | 'themeDay' | 'themeNight' }[] = [
  { id: 'system', key: 'themeSystem' },
  { id: 'light', key: 'themeDay' },
  { id: 'dark', key: 'themeNight' },
];

interface TopBarProps {
  view: View;
  lang: Lang;
  query: string;
  searchPurpose: AppState['searchPurpose'];
  cur: Ref | null;
  route: RouteModel | null;
  dirMode: number;
  selectedRoute: RouteKind;
  topRef: RefObject<HTMLDivElement | null>;
  dirTopRef: RefObject<HTMLDivElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
  profileButtonRef: RefObject<HTMLButtonElement | null>;
  accountMode: 'hover' | 'press' | null;
  wide: boolean;
  settingsInSidebar: boolean;
  session: Session | null;
  account: AccountProfile | null;
  themePref: ThemePref;
  onBack: () => void;
  onGoHome: () => void;
  onSearchFocus: () => void;
  onQueryChange: (query: string) => void;
  onToggleLanguage: () => void;
  onSelectThemeMode: (mode: ThemePref) => void;
  demoOn: boolean;
  onToggleDemo: () => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onToggleAccount: (trigger: 'hover' | 'press') => void;
  onCloseAccount: () => void;
  onOpenLogin: () => void;
  inlineLogin: boolean;
  loginPendingLabel: string | null;
  loginError: string | null;
  onLogout: () => void;
  onSelectMode: (mode: number) => void;
  onEditDestination: () => void;
}

/** Floating search bar, profile menu, category chips, and the directions header. */
export const TopBar = memo(function TopBar(props: TopBarProps) {
  const { view, lang, query, searchPurpose, cur, route, dirMode, accountMode, profileButtonRef, session, account, wide, settingsInSidebar } = props;
  const accountOpen = accountMode !== null && !settingsInSidebar;
  const locale = useLocale();
  const { copy } = locale;
  const searching = view === 'search';
  /* Place shows the place's name with a back button. */
  const place = view === 'place' && cur;
  const initials = account?.displayName.trim().split(/\s+/u).slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '').join('').toLocaleUpperCase();
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  /* Pointer hover leaves focus where it is. */
  useEffect(() => {
    if (accountMode === 'press' && accountOpen) menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [accountMode, accountOpen]);

  /* Close on an outside press. The latest callback is read through a ref so the
     listener is not re-added (and focus not stolen) on every render. */
  const closeRef = useRef(props.onCloseAccount);
  closeRef.current = props.onCloseAccount;

  const cancelMenuClose = useCallback(() => window.clearTimeout(closeTimer.current), []);
  useEffect(() => cancelMenuClose, [cancelMenuClose, accountOpen]);

  useEffect(() => {
    if (!accountOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !profileButtonRef.current?.contains(target)) closeRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [accountOpen, profileButtonRef]);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    /* First Escape only leaves the field; the window handler then stages
       close-layers and back. */
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Enter') {
      document.getElementById('spanel')?.querySelector<HTMLButtonElement>('.row')?.click();
    }
  }, []);

  const openSearch = useCallback(() => {
    props.onSearchFocus();
    props.searchRef.current?.focus();
  }, [props.onSearchFocus, props.searchRef]);

  const searchActive = !settingsInSidebar && (searching || Boolean(place));
  const searchLabel =
    searchPurpose === 'destination' ? copy.whereTo : searchPurpose === 'home' ? copy.chooseHome : searchPurpose === 'work' ? copy.chooseWork : searchPurpose === 'school' ? copy.chooseSchool : copy.search;

  return (
    <div
      className="top"
      id="top"
      ref={props.topRef}
      onPointerEnter={cancelMenuClose}
      onPointerLeave={(event) => {
        if (!wide || !accountOpen || event.pointerType !== 'mouse') return;
        // Allow the pointer to cross the gap between the header and the menu.
        cancelMenuClose();
        closeTimer.current = window.setTimeout(() => closeRef.current(), 220);
      }}
    >
      <div className={`search glass${searchActive ? ' searching' : ''}`} id="searchBar" hidden={!settingsInSidebar && (view === 'dir' || view === 'nav')}>
        <button
          type="button"
          className={`nav-logo${searchActive ? ' collapsed' : ''}`}
          id="sMark"
          aria-label="Chrok"
          title="Chrok"
          aria-hidden={searchActive}
          tabIndex={searchActive ? -1 : 0}
          onClick={props.onGoHome}
        >
          <img src={`${import.meta.env.BASE_URL}chrok-logo.png`} alt="CHROK" height={32} />
        </button>

        <div className={`srch-box${searchActive ? ' open' : ''}`} hidden={settingsInSidebar}>
          <button
            className="search-fab"
            type="button"
            aria-label={searchActive ? copy.back : copy.search}
            title={searchActive ? copy.back : copy.search}
            onClick={searchActive ? props.onBack : openSearch}
          >
            {searchActive ? (
              <Icon name="back" />
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
              </svg>
            )}
          </button>
          <input
            id="q"
            ref={props.searchRef}
            type="search"
            autoComplete="off"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={place ? locale.nameOf(locale.resolve(cur as Ref)) : query}
            onFocus={props.onSearchFocus}
            onChange={(event) => props.onQueryChange(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>

        <div className="nav-actions">
          {searchActive && (place || query) ? (
            <button
              type="button"
              className="search-clear"
              aria-label={copy.clearSearch}
              title={copy.clearSearch}
              onClick={() => {
                props.onQueryChange('');
                openSearch();
              }}
            >
              <Icon name="close" />
            </button>
          ) : null}
          <button
            className="profile-btn"
            id="profileBtn"
            ref={props.profileButtonRef}
            type="button"
            aria-haspopup={settingsInSidebar ? undefined : 'menu'}
            aria-expanded={settingsInSidebar ? undefined : accountOpen}
            aria-controls={settingsInSidebar ? 'mapSettings' : 'profileMenu'}
            aria-label={settingsInSidebar ? copy.back : copy.menu}
            title={settingsInSidebar ? copy.back : copy.menu}
            onPointerEnter={(event) => {
              if (wide && !settingsInSidebar && event.pointerType === 'mouse') props.onToggleAccount('hover');
            }}
            onClick={settingsInSidebar ? props.onCloseSettings : () => props.onToggleAccount('press')}
          >
            {settingsInSidebar ? (
              <Icon name="back" />
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <line x1="4" y1="6.5" x2="20" y2="6.5" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17.5" x2="20" y2="17.5" />
              </svg>
            )}
          </button>
        </div>
      </div>

      <div className="profile-menu glass" id="profileMenu" role="menu" ref={menuRef} hidden={!accountOpen}>
        <div className="menu-account">
          {session?.mode === 'user' ? (
            <div className="menu-profile">
              <span className="menu-profile-avatar" aria-hidden="true">{initials || <Icon name="person" />}</span>
              <strong id="profileLabel">{account?.displayName || copy.profile}</strong>
            </div>
          ) : (
            <span id="profileLabel">{session ? copy.demoAccess : copy.notLoggedIn}</span>
          )}
          {!session && (
            <button
              type="button"
              className="menu-link"
              id="profileRowBtn"
              role="menuitem"
              disabled={Boolean(props.loginPendingLabel)}
              onClick={() => {
                if (!props.inlineLogin) props.onCloseAccount();
                props.onOpenLogin();
              }}
            >
              <span aria-live="polite">{props.loginPendingLabel || copy.login}</span>
            </button>
          )}
        </div>
        {!session && props.loginError && <p className="menu-login-error" role="alert">{props.loginError}</p>}

        <button type="button" className="menu-row" id="menuSettings" role="menuitem" onClick={props.onOpenSettings}>
          <Icon name="gear" />
          <span>{copy.setTitle}</span>
          <Icon name="next" />
        </button>

        <div className="menu-set">
          <span className="menu-lbl" id="menuLangLbl">
            {copy.language}
          </span>
          <div className="theme-seg lang-seg" id="lang" role="group" aria-labelledby="menuLangLbl" data-lang={lang}>
            <span className="theme-seg-thumb" aria-hidden="true" style={{ transform: `translateX(${lang === 'km' ? 100 : 0}%)` }} />
            <button
              type="button"
              role="menuitemradio"
              aria-checked={lang === 'en'}
              onClick={() => {
                if (lang !== 'en') props.onToggleLanguage();
              }}
            >
              English
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={lang === 'km'}
              onClick={() => {
                if (lang !== 'km') props.onToggleLanguage();
              }}
            >
              ភាសាខ្មែរ
            </button>
          </div>
        </div>

        <div className="menu-set">
          <span className="menu-lbl" id="menuThemeLbl">
            {copy.theme}
          </span>
          <div className="theme-seg" role="group" aria-labelledby="menuThemeLbl" data-mode={props.themePref}>
            <span
              className="theme-seg-thumb"
              aria-hidden="true"
              style={{ transform: `translateX(${THEME_MODES.findIndex((m) => m.id === props.themePref) * 100}%)` }}
            />
            {THEME_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="menuitemradio"
                aria-checked={props.themePref === m.id}
                onClick={() => props.onSelectThemeMode(m.id)}
              >
                {copy[m.key]}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="menu-row demo-row" id="menuDemo" role="menuitemcheckbox" aria-checked={props.demoOn} onClick={props.onToggleDemo}>
          <span>
            {copy.demoMode}
            <small>{copy.demoModeSub}</small>
          </span>
          <i className="sw" aria-hidden="true" />
        </button>

        {session && (
          <button type="button" id="profileLogout" role="menuitem" onClick={props.onLogout}>
            {copy.logout}
          </button>
        )}
        <div className="menu-credits" dangerouslySetInnerHTML={ATTRIBUTION_HTML} />
      </div>

      <div className="dir-top glass" id="dirTop" ref={props.dirTopRef} hidden={settingsInSidebar || view !== 'dir'}>
        {!settingsInSidebar && view === 'dir' && route && cur && (
          <DirectionsHeader
            route={route}
            destination={cur}
            mode={dirMode}
            selected={props.selectedRoute}
            onBack={props.onBack}
            onSelectMode={props.onSelectMode}
            onEditDestination={props.onEditDestination}
          />
        )}
      </div>
    </div>
  );
});

interface DirectionsHeaderProps {
  route: RouteModel;
  destination: Ref;
  mode: number;
  selected: RouteKind;
  onBack: () => void;
  onSelectMode: (mode: number) => void;
  onEditDestination: () => void;
}

const DirectionsHeader = memo(function DirectionsHeader({ route, destination, mode, selected, onBack, onSelectMode, onEditDestination }: DirectionsHeaderProps) {
  const view = useView();
  const { copy } = view;
  return (
    <>
      <div className="dir-row">
        <button className="ibtn" id="dBack" aria-label={copy.back} onClick={onBack}>
          <Icon name="back" />
        </button>
        <div className="fields">
          <div className="field from" aria-label={`${copy.from}: ${view.startName}`}>
            {view.startName}
          </div>
          <button className="field to" id="dTo" aria-label={`${copy.to}: ${view.nameOf(view.resolve(destination))}`} onClick={onEditDestination}>
            {view.nameOf(view.resolve(destination))}
          </button>
        </div>
        <button className="ibtn" id="dSwap" aria-label={copy.swap} disabled>
          <Icon name="swap" />
        </button>
      </div>
      <div className="chips sheet-chips has-sel modes" role="group" aria-label={copy.vehicle}>
        {MODE_ICONS.map((icon, index) => {
          const minutes = route.placeholder ? null : view.eta(route, selected, index);
          return (
            <button
              key={icon}
              className="chip chip-labeled"
              aria-pressed={mode === index}
              aria-label={minutes !== null ? `${copy.modes[index]}, ${minutes} ${copy.min}` : copy.modes[index]}
              onClick={() => onSelectMode(index)}
            >
              <Icon name={icon} />
              <span className="chip-lbl">{minutes !== null ? `${minutes} ${copy.min}` : '—'}</span>
            </button>
          );
        })}
      </div>
    </>
  );
});
