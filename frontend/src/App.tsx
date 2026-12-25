import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { authRequest, usesSessionCookie } from './services/adapters/apiAuth';
import { clearSession, readSession, type Session } from './services/session';
import type { AccountProfile, AuthResult } from './services/authTypes';
import { LoadErrorBoundary } from './components/LoadErrorBoundary';
import { useSession } from './hooks/useSession';
import { authService } from './services/authService';
import { isTelegramMiniApp, telegramMiniAppData } from './lib/platform/telegramMiniApp';
import { readTelegramWebHandoff, saveTelegramWebHandoff } from './services/telegramWebHandoff';
import './styles/loginTransition.css';

/** One more try after a short wait, so a single dropped request does not cost the whole screen. */
const retryOnce = <T,>(load: () => Promise<T>): Promise<T> =>
  load().catch(() => new Promise((resolve) => setTimeout(resolve, 800)).then(load));

const loadLoginPage = () => retryOnce(() => import('./pages/LoginPage/LoginPage')).then((module) => ({ default: module.LoginPage }));
const loadMapPage = () => retryOnce(() => import('./pages/MapPage/MapPage')).then((module) => ({ default: module.MapPage }));

/* Always preload the map so users enter the app immediately without a login gate. */
if (typeof window !== 'undefined') {
  loadMapPage().catch(() => {});
}

const LoginPage = lazy(loadLoginPage);
const MapPage = lazy(loadMapPage);
const PublishedLegal = lazy(() => retryOnce(() => import('./pages/LoginPage/components/Accounts')).then((module) => ({ default: module.PublishedLegal })));

function AppFallback({ label }: { label: string }) {
  const isLight = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light';
  return (
    <div
      role="status"
      aria-label={label}
      style={{ minHeight: '100dvh', background: isLight ? '#eef3f8' : '#07111e' }}
    />
  );
}

/** Enter directly into the map; login opens on demand from the profile menu. */
export function App() {
  const session = useSession();
  const [entry] = useState(() => new URLSearchParams(location.search));
  const [legalDocument, setLegalDocument] = useState(() => entry.get('document'));
  const [account, setAccount] = useState<{ session: Session; profile: AccountProfile } | null>(null);
  const accountRevision = useRef(0);
  const restoredSession = useRef<Session | null>(null);
  const [restoreData] = useState(() => !session && entry.get('telegram') !== 'return' && usesSessionCookie()
    ? telegramMiniAppData() : '');
  const [restoring, setRestoring] = useState(Boolean(restoreData));
  const restoreRequest = useRef<Promise<AuthResult> | null>(null);

  useEffect(() => {
    if (!restoreData) return;
    let active = true;
    restoreRequest.current ??= authRequest('telegram/mini-app',
      { init_data: restoreData, intent: 'resume' }, AbortSignal.timeout?.(4000));
    void restoreRequest.current.then(({ account: profile }) => {
      if (!active) return;
      if (profile && !readSession()) {
        const recovered: Session = { mode: 'user', startedAt: new Date().toISOString() };
        restoredSession.current = recovered;
        setAccount({ session: recovered, profile });
        authService.startSession(recovered);
      }
      setRestoring(false);
    });
    return () => { active = false; };
  }, [restoreData]);

  const refreshAccount = useCallback(async () => {
    if (session?.mode !== 'user' || readSession() !== session) return;
    const revision = ++accountRevision.current;
    const result = await authRequest('session');
    if (readSession() !== session || revision !== accountRevision.current) return;
    if (result.account) setAccount({ session, profile: result.account });
    else if (result.code === 'not_signed_in' || (!result.ok && !result.code)) clearSession();
  }, [session]);
  const updateAccount = useCallback((profile: AccountProfile) => {
    if (!session || readSession() !== session) return;
    ++accountRevision.current;
    setAccount({ session, profile });
  }, [session]);

  useEffect(() => {
    if (session?.mode !== 'user') return;
    if (session !== restoredSession.current) void refreshAccount();
    const timer = window.setInterval(refreshAccount, 60000);
    return () => clearInterval(timer);
  }, [session, refreshAccount]);
  const [initialHandoff, setInitialHandoff] = useState(() =>
    !session && !isTelegramMiniApp() ? readTelegramWebHandoff() : null);
  const [authView, setAuthView] = useState<'closed' | 'open' | 'closing'>(initialHandoff ? 'open' : 'closed');
  const authOpen = authView !== 'closed';

  const closeLogin = useCallback(() => {
    saveTelegramWebHandoff(null);
    setInitialHandoff(null);
    const animate = !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    setAuthView(animate ? 'closing' : 'closed');
  }, []);

  useEffect(() => {
    if (authView !== 'closing') return;
    const timer = window.setTimeout(() => setAuthView('closed'), 280);
    return () => window.clearTimeout(timer);
  }, [authView]);

  useEffect(() => {
    if (entry.get('telegram') !== 'return') return;
    let active = true;
    async function resume() {
      const result = await authRequest('telegram/finish', {});
      if (!active) return;
      if (result.session) authService.startSession(result.session);
      else {
        const existing = await authRequest('session');
        if (!active) return;
        if (existing.ok) authService.startSession({ mode: 'user', startedAt: new Date().toISOString() });
        else if (!isTelegramMiniApp()) setAuthView('open');
      }
      const url = new URL(location.href);
      url.searchParams.delete('telegram');
      history.replaceState(history.state, '', url);
    }
    void resume();
    return () => { active = false; };
  }, [entry]);

  useEffect(() => {
    if (session && authView === 'open') closeLogin();
  }, [session, authView, closeLogin]);

  useEffect(() => {
    /* Keep Telegram launch data in its fragment across fullscreen reloads. */
    if (!authOpen && !isTelegramMiniApp() && location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  }, [authOpen]);

  return (
    <LoadErrorBoundary>
      <div inert={authOpen}>
        <Suspense fallback={<AppFallback label="Loading Chrok" />}>
          <MapPage session={session} account={account?.session === session ? account.profile : null}
            onRefreshAccount={refreshAccount} onUpdateAccount={updateAccount}
            restoringSession={restoring} onOpenLogin={() => setAuthView('open')}
            loginOpen={authOpen} onCloseLogin={closeLogin} />
        </Suspense>
      </div>
      {authOpen && (
        <Suspense fallback={null}>
          <div className="login-transition" data-closing={authView === 'closing' || undefined}
            inert={authView === 'closing'}>
            <LoginPage onClose={closeLogin} initialHandoff={initialHandoff} />
          </div>
        </Suspense>
      )}
      <Suspense fallback={null}>
        {(legalDocument === 'terms' || legalDocument === 'privacy') && (
          <PublishedLegal
            kind={legalDocument}
            lang={entry.get('lang') === 'km' ? 'km' : 'en'}
            close={() => {
              setLegalDocument(null);
              const url = new URL(location.href);
              url.searchParams.delete('document');
              url.searchParams.delete('lang');
              history.replaceState(history.state, '', url);
            }}
          />
        )}
      </Suspense>
    </LoadErrorBoundary>
  );
}
