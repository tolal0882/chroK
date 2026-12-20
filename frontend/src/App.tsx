import { lazy, Suspense, useEffect, useState } from 'react';
import { authRequest } from './services/adapters/apiAuth';
import { clearSession, readSession } from './services/session';
import { useSession } from './hooks/useSession';
import { authService } from './services/authService';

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
  useEffect(() => {
    if (session?.mode !== 'user') return;
    const check = async () => {
      const result = await authRequest('session');
      if (!result.ok && result.code !== 'network_error' && readSession() === session) clearSession();
    };
    void check();
    const timer = window.setInterval(check, 60000);
    return () => clearInterval(timer);
  }, [session]);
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
        <LoginPage onClose={() => setAuthOpen(false)} />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<AppFallback label="Loading Chrok" />}>
      <MapPage session={session} enteringFromLogin={enteringMap} onOpenLogin={() => setAuthOpen(true)} />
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
