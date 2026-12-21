import { useRef, useState } from 'react';
import { isTelegramMiniApp, telegramMiniAppData } from '../lib/platform/telegramMiniApp';
import { authCopyFor } from '../pages/LoginPage/authCopy';
import { authRequest, version } from '../services/adapters/apiAuth';
import { authService } from '../services/authService';
import type { Lang } from '../types';

export function useTelegramSignIn(lang: Lang, restoringSession: boolean, openWebsiteLogin: () => void, announce: (text: string) => void) {
  const t = authCopyFor(lang);
  const data = telegramMiniAppData();
  const direct = isTelegramMiniApp();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify(intent: 'login' | 'register'): Promise<string | null> {
    if (inFlight.current) return null;
    inFlight.current = true;
    setPending(true);
    setError(null);
    const result = await authRequest('telegram/mini-app', {
      init_data: data, intent, ...(intent === 'register' ? { consent: version } : {}),
    });
    inFlight.current = false;
    setPending(false);

    if (result.session) {
      authService.startSession(result.session);
      setNeedsConsent(false);
      announce(t.signedInButton);
      return null;
    }
    if (intent === 'login' && result.code === 'consent_required') {
      setNeedsConsent(true);
      return null;
    }
    if (result.code === 'already_exists') return t.socialAccountExists;
    if (result.code === 'link_required') return t.miniAppLinkRequired;
    if (['invalid_identity', 'used_identity', 'telegram_init_expired'].includes(result.code ?? '')) return t.miniAppReopen;
    return t.miniAppUnavailable;
  }

  async function signIn() {
    if (restoringSession) return;
    if (!direct) {
      openWebsiteLogin();
      return;
    }
    if (!data) {
      setError(t.miniAppReopen);
      return;
    }
    const failure = await verify('login');
    if (failure) setError(failure);
  }

  return {
    direct,
    signIn,
    pendingLabel: pending || restoringSession ? t.miniAppVerifying : null,
    error,
    needsConsent,
    dismissConsent: () => setNeedsConsent(false),
    register: () => verify('register'),
  };
}
