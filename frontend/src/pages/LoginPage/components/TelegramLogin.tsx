import { useEffect, useId, useMemo, useState } from 'react';
import { Icon } from '../../../components/Icon';
import type { Copy } from '../../../i18n';
import { clockText } from '../../../i18n';
import { readSavedPlaces, writeSavedPlaces, type SavedKind, type SavedPlaces } from '../../../lib/savedPlaces';
import { searchLivePlaces } from '../../../services/apiClient';
import { places, spots } from '../../../services/floodData';
import type { Lang } from '../../../types';
import { ChrokLogo } from '../mobile/MobileLogin';

/** The Telegram bot's username, without "@". No bot is set up yet, so this is usually empty. */
const BOT = String(import.meta.env.VITE_TELEGRAM_BOT ?? '').trim().replace(/^@/, '');
const botLink = () => `https://t.me/${encodeURIComponent(BOT)}?start=alerts`;

const KINDS: SavedKind[] = ['home', 'work'];

interface TelegramLoginProps {
  copy: Copy;
  lang: Lang;
  onGuest: () => void;
}

type Step = 'start' | 'places' | 'finish';

interface Hit {
  n: string;
  k?: string;
  p: [number, number];
}

/** Search box for Home or Work: bundled places first, then the live Phnom Penh search. */
function PlacePicker({ copy, lang, onPick }: { copy: Copy; lang: Lang; onPick: (hit: Hit) => void }) {
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState<Hit[]>([]);
  const listId = useId();
  const needle = query.trim().toLowerCase();

  const local = useMemo<Hit[]>(() => {
    if (!needle) return [];
    return places
      .slice(1)
      .filter((p) => `${p.n} ${p.k}`.toLowerCase().includes(needle))
      .slice(0, 5)
      .map((p) => ({ n: p.n, k: p.k, p: [p.p[0], p.p[1]] }));
  }, [needle]);

  useEffect(() => {
    if (needle.length < 2) {
      setRemote([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      searchLivePlaces(query.trim(), 5).then((rows) => {
        if (active) setRemote((rows ?? []).map((r) => ({ n: r.name, k: r.name_km || undefined, p: [r.lat, r.lng] })));
      });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [needle, query]);

  const hits = [...local, ...remote.filter((r) => !local.some((l) => l.n.toLowerCase() === r.n.toLowerCase()))].slice(0, 6);

  return (
    <div className="tg-pick">
      <input
        type="search"
        className="tg-input"
        placeholder={copy.searchPlace}
        aria-label={copy.searchPlace}
        aria-controls={listId}
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="tg-hits" id={listId}>
        {hits.map((hit) => (
          <li key={`${hit.n}-${hit.p[0]}-${hit.p[1]}`}>
            <button type="button" onClick={() => onPick(hit)}>
              {lang === 'km' && hit.k ? hit.k : hit.n}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Login with only two ways in: Telegram (for flood alerts) and guest.
 * It never says alerts are on: the rider finishes by pressing Start in the bot.
 */
export function TelegramLogin({ copy, lang, onGuest }: TelegramLoginProps) {
  const [step, setStep] = useState<Step>('start');
  const [notReady, setNotReady] = useState(false);
  const [saved, setSaved] = useState<SavedPlaces>(readSavedPlaces);
  const [picking, setPicking] = useState<SavedKind | null>(null);

  useEffect(() => {
    document.querySelector<HTMLElement>('#tgTitle')?.focus({ preventScroll: true });
  }, [step]);

  const continueWithTelegram = () => {
    if (!BOT) {
      setNotReady(true);
      return;
    }
    setStep('places');
  };

  const turnOn = () => {
    writeSavedPlaces(saved);
    window.open(botLink(), '_blank', 'noopener');
    setStep('finish');
  };

  /* An example message, with real clock times and a real flooding street. */
  const example = copy.msgExample(clockText(lang, 30), lang === 'km' ? spots[0].k : spots[0].n, clockText(lang, 15));

  if (step === 'places') {
    return (
      <section className="m-card tg" aria-labelledby="tgTitle">
        <h1 id="tgTitle" className="tg-title tg-title-sm" tabIndex={-1}>
          {copy.placesTitle}
        </h1>
        <ul className="tg-places">
          {KINDS.map((kind) => {
            const place = saved[kind];
            const label = kind === 'home' ? copy.placeHome : copy.placeWork;
            return (
              <li key={kind}>
                <div className="tg-place">
                  <Icon name={kind === 'home' ? 'home' : 'work'} />
                  <span className="tg-place-txt">
                    <span className="t">{label}</span>
                    {place ? <span className="m">{lang === 'km' && place.k ? place.k : place.n}</span> : null}
                  </span>
                  <button
                    type="button"
                    className="tg-link"
                    aria-label={`${place ? copy.placeChange : copy.placeAdd}: ${label}`}
                    aria-expanded={picking === kind}
                    onClick={() => setPicking(picking === kind ? null : kind)}
                  >
                    {place ? copy.placeChange : copy.placeAdd}
                  </button>
                </div>
                {picking === kind ? (
                  <PlacePicker
                    copy={copy}
                    lang={lang}
                    onPick={(hit) => {
                      setSaved((cur) => ({ ...cur, [kind]: hit }));
                      setPicking(null);
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="tg-example">
          <p className="tg-sub">{copy.msgLike}</p>
          <p className="tg-msg">{example}</p>
        </div>
        <button type="button" className="m-primary tg-btn" disabled={!saved.home && !saved.work} onClick={turnOn}>
          {copy.turnOnAlerts}
        </button>
      </section>
    );
  }

  if (step === 'finish') {
    return (
      <section className="m-card tg" aria-labelledby="tgTitle">
        <div className="tg-why">
          <h1 id="tgTitle" className="tg-title" tabIndex={-1}>
            {copy.tgFinishTitle}
          </h1>
          <p className="tg-body">{copy.tgFinishBody}</p>
        </div>
        <div className="tg-btns">
          <a className="m-primary tg-btn" href={botLink()} target="_blank" rel="noopener noreferrer">
            {copy.tgOpenAgain}
          </a>
          <button type="button" className="m-guest tg-btn" onClick={onGuest}>
            {copy.backToMap}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="m-card tg" aria-labelledby="tgTitle">
      <div className="tg-brand">
        <ChrokLogo />
        <p>{copy.tgTagline}</p>
      </div>
      <div className="tg-why">
        <h1 id="tgTitle" className="tg-title" tabIndex={-1}>
          {copy.tgTitle}
        </h1>
        <p className="tg-body">{copy.tgBody}</p>
      </div>
      <div className="tg-btns">
        <button type="button" className="m-primary tg-btn" onClick={continueWithTelegram} aria-describedby={notReady ? 'tgStatus' : undefined}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 3 3 10.5l7.5 3 3 7.5z" />
            <path d="m10.5 13.5 4-4" />
          </svg>
          {copy.tgContinue}
        </button>
        <button type="button" className="m-guest tg-btn" onClick={onGuest}>
          {copy.tgGuest}
        </button>
        <p className="tg-status" id="tgStatus" role="status">
          {notReady ? copy.tgNotReady : ''}
        </p>
      </div>
    </section>
  );
}
