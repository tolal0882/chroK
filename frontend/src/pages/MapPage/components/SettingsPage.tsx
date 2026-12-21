import { memo, useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../../../components/Icon';
import type { IconName } from '../../../components/icons';
import type { ThemePref } from '../../../hooks/useTheme';
import type { MapStyleId } from '../../../lib/map/customStyle';
import { getPreference, setPreference } from '../../../lib/platform/preferences';
import type { SavedKind, SavedPlaces } from '../../../lib/savedPlaces';
import { authRequest } from '../../../services/adapters/apiAuth';
import type { AccountProfile, Provider } from '../../../services/authTypes';
import type { Session } from '../../../services/session';
import type { Lang, Ref } from '../../../types';
import { ProviderDialog } from '../../LoginPage/components/Accounts';
import { GoogleIcon, TelegramIcon } from '../../LoginPage/components/SocialAuthRow';
import { useLocale } from '../ViewContext';
import { AccountConfirmation } from './AccountConfirmation';
import { Tutorial } from './Tutorial';

interface SettingsPageProps {
  inSidebar: boolean;
  session: Session | null;
  account: AccountProfile | null;
  onRefreshAccount: () => Promise<void>;
  onUpdateAccount: (profile: AccountProfile) => void;
  themePref: ThemePref;
  mapStyle: MapStyleId;
  glassLevel: number;
  places: SavedPlaces;
  /** Starred places, keyed by kind + index ("p3"). */
  starred: Record<string, boolean>;
  onSelectLanguage: (lang: Lang) => void;
  onSelectTheme: (theme: ThemePref) => void;
  onSelectMapStyle: (style: MapStyleId) => void;
  onChangeGlass: (level: number) => void;
  onOpenLogin: () => void;
  loginPendingLabel: string | null;
  loginError: string | null;
  onOpenPlace: (ref: Ref) => void;
  onChangePlace: (kind: SavedKind) => void;
  onRemovePlace: (kind: SavedKind) => void;
  onClose: () => void;
}

const KINDS: SavedKind[] = ['home', 'work'];
const PROVIDER_ICONS = { telegram: TelegramIcon, google: GoogleIcon };
const PROVIDER_LABELS = { telegram: 'Telegram', google: 'Google' };
const PROVIDERS: Provider[] = ['telegram', 'google'];

/** A yes/no choice kept on this device. */
function useSwitch(name: string) {
  const [on, setOn] = useState(() => getPreference(name, 'off') === 'on');
  const set = (next: boolean) => {
    setPreference(name, next ? 'on' : 'off');
    setOn(next);
  };
  return [on, set] as const;
}

interface RowProps {
  icon: IconName;
  title: string;
  sub?: string;
  onClick: () => void;
  expanded?: boolean;
}

function Row({ icon, title, sub, onClick, expanded }: RowProps) {
  return (
    <button type="button" className="set-row" aria-expanded={expanded} onClick={onClick}>
      <span className="set-ic">
        <Icon name={icon} />
      </span>
      <span className="set-txt">
        <b>{title}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <span className="set-next">
        <Icon name="next" />
      </span>
    </button>
  );
}

interface ChoiceRowProps<T extends string> {
  icon: IconName;
  title: string;
  value: T;
  options: { id: T; label: string }[];
  onSelect: (id: T) => void;
}

/** A row that opens its choices right below it. */
function ChoiceRow<T extends string>({ icon, title, value, options, onSelect }: ChoiceRowProps<T>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="set-item">
      <Row icon={icon} title={title} sub={options.find((o) => o.id === value)?.label} expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="set-opts" role="group" aria-label={title}>
          {options.map((o) => (
            <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onSelect(o.id)}>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SwitchRow({ icon, title, sub, on, onToggle, busy }: {
  icon: IconName; title: string; sub: string; on: boolean; onToggle: () => void; busy?: boolean;
}) {
  return (
    <button type="button" className="set-row" role="switch" aria-checked={on} disabled={busy} onClick={onToggle}>
      <span className="set-ic">
        <Icon name={icon} />
      </span>
      <span className="set-txt">
        <b>{title}</b>
        <small aria-live={busy === undefined ? undefined : 'polite'}>{sub}</small>
      </span>
      <span className="set-switch" aria-hidden="true" />
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="set-sec">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Settings opened from the menu: a full page on phones, the side panel on tablets and desktop. */
export const SettingsPage = memo(function SettingsPage(props: SettingsPageProps) {
  const { inSidebar, session, account, places, starred, onRefreshAccount, onUpdateAccount } = props;
  const locale = useLocale();
  const { copy, lang } = locale;
  const [page, setPage] = useState<'main' | 'saved' | 'tutorial'>('main');
  const [providerAction, setProviderAction] = useState<{ provider: Provider; kind: 'link' | 'disconnect' } | null>(null);
  const [accountNotice, setAccountNotice] = useState('');
  const [telegram, setTelegram] = useSwitch('telegram-alerts');
  const [reminder, setReminder] = useSwitch('departure-reminders');
  const rootRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const member = session?.mode === 'user';
  const starredRefs = Object.keys(starred)
    .filter((key) => starred[key])
    .map((key) => ({ kind: key[0], i: Number(key.slice(1)) }) as Ref);
  const count = KINDS.filter((kind) => places[kind]).length + starredRefs.length;
  const title = page === 'saved' ? copy.setSaved : copy.setTitle;

  const onLinked = useCallback((profile?: AccountProfile) => {
    if (profile) onUpdateAccount(profile);
    else void onRefreshAccount();
  }, [onRefreshAccount, onUpdateAccount]);

  const disconnect = async (provider: Provider) => {
    const result = await authRequest('disconnect', { provider });
    if (result.code === 'last_sign_in_method') return copy.accountKeepMethod;
    if (result.code === 'reauth_required') return copy.accountRecentSignIn;
    if (!result.ok || !result.account) return copy.accountUpdateFailed;
    onUpdateAccount(result.account);
    setAccountNotice(copy.accountDisconnected(PROVIDER_LABELS[provider]));
    return null;
  };

  useEffect(() => {
    rootRef.current?.querySelector('.set-body')?.scrollTo(0, 0);
    (backRef.current ?? rootRef.current)?.focus();
  }, [page, inSidebar]);

  const back = () => (page === 'main' ? props.onClose() : setPage('main'));

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    /* The map has its own shortcuts (T, L, /, Escape). They stay off while this page is open. */
    event.stopPropagation();
    if (providerAction) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      back();
    } else if (event.key === 'Tab' && !inSidebar) {
      const items = rootRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input');
      if (!items?.length) return;
      const edge = event.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge) {
        event.preventDefault();
        (event.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    }
  };

  if (page === 'tutorial') return <Tutorial onSkip={() => setPage('main')} onFinish={props.onClose} />;

  return (
    <div
      className="set glass"
      id="mapSettings"
      ref={rootRef}
      role={inSidebar ? 'region' : 'dialog'}
      aria-modal={inSidebar ? undefined : true}
      aria-label={title}
      tabIndex={inSidebar ? -1 : undefined}
      onKeyDown={onKeyDown}
    >
      <header className="set-head">
        {(!inSidebar || page === 'saved') && (
          <button type="button" ref={backRef} aria-label={copy.back} onClick={back}>
            <Icon name="back" />
          </button>
        )}
        <span>{title}</span>
      </header>

      {page === 'main' ? (
        <div className="set-body">
          <h1>{copy.setPrefs}</h1>
          <Section title={copy.setApp}>
            <ChoiceRow
              icon="globe"
              title={copy.language}
              value={lang}
              options={[
                { id: 'en', label: 'English' },
                { id: 'km', label: 'ភាសាខ្មែរ' },
              ]}
              onSelect={props.onSelectLanguage}
            />
            <ChoiceRow
              icon="moon"
              title={copy.theme}
              value={props.themePref}
              options={[
                { id: 'system', label: copy.themeSystem },
                { id: 'light', label: copy.themeDay },
                { id: 'dark', label: copy.themeNight },
              ]}
              onSelect={props.onSelectTheme}
            />
            <ChoiceRow
              icon="map"
              title={copy.mapStyle}
              value={props.mapStyle}
              options={[
                { id: 'monsoon', label: copy.styleMonsoon },
                { id: 'osm', label: copy.styleOsmFull },
              ]}
              onSelect={props.onSelectMapStyle}
            />
            <div className="set-row">
              <span className="set-ic">
                <Icon name="drop" />
              </span>
              <label className="set-txt" htmlFor="glassRange">
                <b>{copy.liquidGlass}</b>
                <small>{props.glassLevel}%</small>
              </label>
              <input
                id="glassRange"
                type="range"
                className="glass-range"
                min={0}
                max={100}
                step={1}
                value={props.glassLevel}
                style={{ '--fill': `${props.glassLevel}%` } as CSSProperties}
                onChange={(event) => props.onChangeGlass(Number(event.target.value))}
              />
            </div>
          </Section>

          <Section title={copy.setAlerts}>
            {/* The backend cannot send messages yet, so an "on" switch says so. Change `setNotReady` when it can. */}
            <SwitchRow
              icon="plane"
              title={copy.setTelegram}
              sub={!member ? props.loginPendingLabel || props.loginError || copy.setLoginFirst : telegram ? copy.setNotReady : copy.setTelegramSub}
              busy={!member && Boolean(props.loginPendingLabel)}
              on={member && telegram}
              onToggle={() => (member ? setTelegram(!telegram) : props.onOpenLogin())}
            />
            <SwitchRow
              icon="bell"
              title={copy.setReminder}
              sub={reminder ? copy.setNotReady : copy.setReminderSub}
              on={reminder}
              onToggle={() => setReminder(!reminder)}
            />
            <Row icon="star" title={copy.setSaved} sub={copy.setPlaces(count)} onClick={() => setPage('saved')} />
          </Section>

          {member && (
            <Section title={copy.setAccount}>
              {account ? PROVIDERS.map((provider) => {
                const label = PROVIDER_LABELS[provider];
                const ProviderIcon = PROVIDER_ICONS[provider];
                const connected = Object.hasOwn(account.connections, provider);
                return (
                  <button key={provider} type="button" className="set-row" onClick={() => {
                    setAccountNotice('');
                    setProviderAction({ provider, kind: connected ? 'disconnect' : 'link' });
                  }}>
                    <span className="set-ic set-provider-icon"><ProviderIcon /></span>
                    <span className="set-txt"><b>{connected ? label : copy.setLink(label)}</b></span>
                    {connected && <span className="set-connected">{copy.accountConnected}</span>}
                    <span className="set-next"><Icon name="next" /></span>
                  </button>
                );
              }) : (
                <button type="button" className="set-act" onClick={() => void onRefreshAccount()}>{copy.accountLoad}</button>
              )}
              {accountNotice && <p className="set-account-notice" role="status">{accountNotice}</p>}
            </Section>
          )}

          <Section title={copy.setHelp}>
            <Row icon="play" title={copy.setTutorial} sub={copy.setTutorialSub} onClick={() => setPage('tutorial')} />
          </Section>
        </div>
      ) : (
        <div className="set-body">
          <Section title={copy.yourPlaces}>
            {KINDS.map((kind) => {
              const place = places[kind];
              const label = kind === 'home' ? copy.placeHome : copy.placeWork;
              const change = () => {
                props.onClose();
                props.onChangePlace(kind);
              };
              if (!place) return <Row key={kind} icon={kind} title={kind === 'home' ? copy.addHome : copy.addWork} onClick={change} />;
              return (
                <div key={kind} className="set-row">
                  <span className="set-ic">
                    <Icon name={kind} />
                  </span>
                  <span className="set-txt">
                    <b>{label}</b>
                    <small>{lang === 'km' && place.k ? place.k : place.n}</small>
                  </span>
                  <button type="button" className="set-act" aria-label={`${copy.placeChange} ${label}`} onClick={change}>
                    {copy.placeChange}
                  </button>
                  <button
                    type="button"
                    className="set-act danger"
                    aria-label={`${copy.setRemove} ${label}`}
                    onClick={() => {
                      props.onRemovePlace(kind);
                      backRef.current?.focus();
                    }}
                  >
                    {copy.setRemove}
                  </button>
                </div>
              );
            })}
          </Section>
          {starredRefs.length > 0 && (
            <Section title={copy.setStarred}>
              {starredRefs.map((ref) => {
                const record = locale.resolve(ref);
                return (
                  <Row
                    key={ref.kind + ref.i}
                    icon="star"
                    title={locale.nameOf(record)}
                    sub={locale.distance(record)}
                    onClick={() => {
                      props.onClose();
                      props.onOpenPlace(ref);
                    }}
                  />
                );
              })}
            </Section>
          )}
        </div>
      )}
      {providerAction?.kind === 'link' && (
        <ProviderDialog mode="link" provider={providerAction.provider} lang={lang}
          close={() => setProviderAction(null)} onLinked={onLinked} />
      )}
      {providerAction?.kind === 'disconnect' && (
        <AccountConfirmation
          title={copy.accountManage(PROVIDER_LABELS[providerAction.provider])}
          description={account?.connections[providerAction.provider] || copy.accountConnected}
          confirmLabel={copy.accountDisconnect(PROVIDER_LABELS[providerAction.provider])}
          mark={providerAction.provider === 'telegram' ? <TelegramIcon /> : <GoogleIcon />}
          onClose={() => setProviderAction(null)}
          onConfirm={() => disconnect(providerAction.provider)}
        />
      )}
    </div>
  );
});
