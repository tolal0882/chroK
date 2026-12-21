import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { authRequest } from './services/adapters/apiAuth';
import { clearSession, readSession, type Session } from './services/session';
import type { AccountProfile } from './services/authTypes';
import { useSession } from './hooks/useSession';
import { authService } from './services/authService';
import { telegramMiniAppData } from './lib/platform/telegramMiniApp';

const loadLoginPage = () => import('./pages/LoginPage/LoginPage').then((module) => ({ default: module.LoginPage }));
const loadMapPage = () => import('./pages/MapPage/MapPage').then((module) => ({ default: module.MapPage }));

/* Always preload the map so users enter the app immediately without a login gate. */
if (typeof window !== 'undefined') {
  void loadMapPage();
}

const LoginPage = lazy(loadLoginPage);
const MapPage = lazy(loadMapPage);
const PublishedLegal = lazy(() => import('./pages/LoginPage/components/Accounts').then((module) => ({ default: module.PublishedLegal })));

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
    void refreshAccount();
    const timer = window.setInterval(refreshAccount, 60000);
    return () => clearInterval(timer);
  }, [session, refreshAccount]);
  const [authOpen, setAuthOpen] = useState(false);
  const [enteringMap, setEnteringMap] = useState(false);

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
        else setAuthOpen(true);
      }
      const url = new URL(location.href);
      url.searchParams.delete('telegram');
      history.replaceState(null, '', url);
    }
    void resume();
    return () => { active = false; };
  }, [entry]);

  useEffect(() => {
    if (session && authOpen) {
      setEnteringMap(true);
      setAuthOpen(false);
    }
  }, [session, authOpen]);

  useEffect(() => {
    /* Drop the login screen's #hash whenever the map is active. */
    if (!authOpen && location.hash) history.replaceState(null, '', location.pathname + location.search);
  }, [authOpen]);

  if (authOpen) {
    return (
      <Suspense fallback={<AppFallback label="Loading sign in" />}>
        <LoginPage telegramInitData={telegramMiniAppData()} onClose={() => setAuthOpen(false)} />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<AppFallback label="Loading Chrok" />}>
      <MapPage session={session} account={account?.session === session ? account.profile : null}
        onRefreshAccount={refreshAccount} onUpdateAccount={updateAccount}
        enteringFromLogin={enteringMap} onOpenLogin={() => setAuthOpen(true)} />
      {(legalDocument === 'terms' || legalDocument === 'privacy') && (
        <PublishedLegal
          kind={legalDocument}
          lang={entry.get('lang') === 'km' ? 'km' : 'en'}
          close={() => {
            setLegalDocument(null);
            const url = new URL(location.href);
            url.searchParams.delete('document');
            url.searchParams.delete('lang');
            history.replaceState(null, '', url);
          }}
        />
      )}
    </Suspense>
  );
}
