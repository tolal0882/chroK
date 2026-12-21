import { providers } from '../../services/adapters/apiAuth';
import { Legal, ProviderDialog, TelegramBotDialog, TelegramMiniAppDialog, type Provider } from './components/Accounts';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { authService } from '../../services/authService';
import type { Session } from '../../services/session';
import { useTheme } from '../../hooks/useTheme';
import mobileCss from './mobile/mobileLogin.css?inline';
import { authCopyFor } from './authCopy';
import { CambodiaFlag, UkFlag } from './components/FlagIcons';
import { LoginArt } from './components/LoginArt';
import { ChrokLogo, MobileLogin, MobileLoginInfo } from './mobile/MobileLogin';
import { ForgotScreen } from './screens/ForgotScreen';
import { RegisterScreen } from './screens/RegisterScreen';
import { ResetScreen } from './screens/ResetScreen';
import { VerifyScreen } from './screens/VerifyScreen';
import { getPreference, setPreference } from '../../lib/platform/preferences';
import type { Lang } from '../../types';
import { useAuthScreen } from './useAuthScreen';
import { emailOK, phoneDigits } from './validation';

const DEFAULT_MASKS = { email: 'yo•••@example.com', phone: '+855 •• ••• 482' };
const CARD_COLOR_TRANSITION =
  'background-color 0.45s cubic-bezier(0.4, 0, 0.2, 1), color 0.45s cubic-bezier(0.4, 0, 0.2, 1), border-color 0.45s cubic-bezier(0.4, 0, 0.2, 1)';

const preventPointerFocus = (event: React.MouseEvent<HTMLButtonElement>) => {
  event.preventDefault();
};

function handlePointerButtonClick(
  event: React.MouseEvent<HTMLButtonElement>,
  action: () => void,
) {
  if (event.detail > 0) event.currentTarget.blur();
  action();
}

function maskEmail(email: string): string {
  const [name, domain] = email.trim().split('@');
  return `${name.slice(0, 2)}${'•'.repeat(Math.min(3, Math.max(1, name.length - 2)))}@${domain}`;
}

interface LoginPageProps {
  onClose?: () => void;
  telegramInitData?: string;
}

/** The sign-in, register, recovery and verification screens. */
export function LoginPage({ onClose, telegramInitData }: LoginPageProps) {
  const screen = useAuthScreen();
  const [lang, setLang] = useState<Lang>(() => (getPreference('lang', 'en') === 'km' ? 'km' : 'en'));
  const t = authCopyFor(lang);
  const theme = useTheme();
  const [social, setSocial] = useState<{ provider: Provider; mode: 'login' | 'register' } | null>(
    () => telegramInitData ? { provider: 'telegram', mode: 'login' } : null,
  );
  const [authenticated, setAuthenticated] = useState<Session | null>(null);
  const [leaving, setLeaving] = useState(false);
  const openRegister = () => {
    setSocial(null);
    window.location.hash = '#register';
  };
  const openSignIn = () => {
    setSocial(null);
    window.location.hash = '#login';
  };
  const showSuccess = useCallback((session: Session) => {
    setSocial(null);
    setAuthenticated(session);
    window.location.hash = '#login';
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    let hold: number | undefined;
    let transition: number | undefined;
    const clearTimers = () => {
      window.clearTimeout(hold);
      window.clearTimeout(transition);
    };
    const update = () => {
      clearTimers();
      setLeaving(false);
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
      hold = window.setTimeout(() => {
        setLeaving(true);
        const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
        transition = window.setTimeout(() => authService.startSession(authenticated), reducedMotion ? 0 : 240);
      }, 900);
    };
    update();
    window.addEventListener('focus', update);
    window.addEventListener('blur', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimers();
      window.removeEventListener('focus', update);
      window.removeEventListener('blur', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [authenticated]);
  const [sms, setSms] = useState(false);
  useEffect(() => {
    void providers().then(config => setSms(Boolean(config.sms))).catch(() => setSms(false));
  }, []);
  const [legal, setLegal] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [challenge, setChallenge] = useState('');
  const [recoveryFlow, setRecoveryFlow] = useState(false);
  const [masks, setMasks] = useState(DEFAULT_MASKS);
  const cardRef = useRef<HTMLElement>(null);
  const prevScreenRef = useRef(screen);
  const lastHeightRef = useRef(0);
  const animatingHeightRef = useRef(false);
  const heightCleanupRef = useRef<(() => void) | null>(null);

  const toggleLang = () => {
    setLang((current) => {
      const next: Lang = current === 'en' ? 'km' : 'en';
      setPreference('lang', next);
      return next;
    });
  };

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    lastHeightRef.current = el.getBoundingClientRect().height;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!animatingHeightRef.current) {
        lastHeightRef.current = el.getBoundingClientRect().height;
      }
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      heightCleanupRef.current?.();
      heightCleanupRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el || prevScreenRef.current === screen) return;
    prevScreenRef.current = screen;
    el.scrollTop = 0;

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      heightCleanupRef.current?.();
      heightCleanupRef.current = null;
      el.style.height = '';
      el.style.overflow = '';
      el.style.transition = '';
      animatingHeightRef.current = false;
      lastHeightRef.current = el.getBoundingClientRect().height;
      return;
    }

    const fromH = animatingHeightRef.current
      ? el.getBoundingClientRect().height
      : lastHeightRef.current;

    heightCleanupRef.current?.();
    heightCleanupRef.current = null;

    el.style.transition = 'none';
    el.style.height = '';
    el.style.overflow = '';
    const toH = el.getBoundingClientRect().height;

    if (fromH > 0 && toH > 0 && Math.abs(fromH - toH) > 2) {
      animatingHeightRef.current = true;
      el.style.height = `${fromH}px`;
      el.style.overflow = 'hidden';
      void el.offsetHeight;
      el.style.transition = `height 0.34s cubic-bezier(0.22, 1, 0.36, 1), ${CARD_COLOR_TRANSITION}`;
      el.style.height = `${toH}px`;

      const finish = () => {
        window.clearTimeout(timer);
        el.removeEventListener('transitionend', onEnd);
        el.style.height = '';
        el.style.overflow = '';
        el.style.transition = '';
        animatingHeightRef.current = false;
        lastHeightRef.current = el.getBoundingClientRect().height;
        heightCleanupRef.current = null;
      };
      const onEnd = (event: TransitionEvent) => {
        if (event.target === el && event.propertyName === 'height') finish();
      };
      const timer = window.setTimeout(finish, 380);
      el.addEventListener('transitionend', onEnd);
      heightCleanupRef.current = () => {
        window.clearTimeout(timer);
        el.removeEventListener('transitionend', onEnd);
        animatingHeightRef.current = false;
      };
    } else {
      el.style.transition = '';
      animatingHeightRef.current = false;
      lastHeightRef.current = toH;
    }
  }, [screen]);

  useEffect(() => {
    document.documentElement.lang = lang;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute('content');
    meta?.setAttribute('content', theme.isDark ? '#07111e' : '#eef3f8');
    return () => {
      if (previous) meta?.setAttribute('content', previous);
    };
  }, [screen, theme.isDark, lang]);

  useEffect(() => {
    if (!onClose || legal || social || authenticated) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, legal, social, authenticated]);

  const begin = ({ email, phone }: { email: string; phone: string }, id: string, recovery: boolean) => {
    setRecoveryFlow(recovery);
    setChallenge(id);
    setResetToken('');
    const digits = phoneDigits(phone);
    setMasks({
      email: emailOK(email) ? maskEmail(email) : DEFAULT_MASKS.email,
      phone: digits ? `+855 •• ••• ${digits.slice(-3).padStart(3, '•')}` : DEFAULT_MASKS.phone,
    });
  };

  const renderActionButtons = () => (
    <>
      <button
        type="button"
        className="m-theme-toggle m-icon-btn"
        onMouseDown={preventPointerFocus}
        onClick={(event) => handlePointerButtonClick(event, theme.toggle)}
        aria-label={theme.isDark ? t.themeToLight : t.themeToDark}
        title={theme.isDark ? t.themeToLight : t.themeToDark}
      >
        <span className="m-icon-stack" aria-hidden="true">
          <svg className={`m-toggle-icon${theme.isDark ? ' is-active' : ''}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
          <svg className={`m-toggle-icon${!theme.isDark ? ' is-active' : ''}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        </span>
      </button>
      <button
        type="button"
        className="m-lang-toggle m-icon-btn"
        onMouseDown={preventPointerFocus}
        onClick={(event) => handlePointerButtonClick(event, toggleLang)}
        aria-label={lang === 'en' ? t.switchToKm : t.switchToEn}
        title={lang === 'en' ? t.switchToKm : t.switchToEn}
      >
        <span className="m-icon-stack" aria-hidden="true">
          <span className={`m-toggle-icon${lang === 'km' ? ' is-active' : ''}`}>
            <CambodiaFlag />
          </span>
          <span className={`m-toggle-icon${lang === 'en' ? ' is-active' : ''}`}>
            <UkFlag />
          </span>
        </span>
      </button>
    </>
  );

  return (
    <div className="login-page" data-theme={theme.theme} data-leaving={leaving || undefined} lang={lang}>
      <style>{mobileCss}</style>
      <LoginArt theme={theme.theme} />

      <div className="m-top-controls">
        {onClose && !authenticated && (
          <button
            type="button"
            className="m-back-btn"
            onMouseDown={preventPointerFocus}
            onClick={(event) => handlePointerButtonClick(event, onClose)}
            aria-label={t.backToMap}
            title={t.backToMap}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            <span>{t.map}</span>
          </button>
        )}
        <div className="m-top-actions">{renderActionButtons()}</div>
      </div>

      <main className="m-login" id="authMain">
        {screen === 'login' && <MobileLoginInfo t={t} />}
        <section ref={cardRef} className={`m-card m-auth-card${screen === 'login' ? '' : ' m-card-auth'}`}>
          <div className="m-brand">
            <div className="m-brand-row">
              <ChrokLogo />
              <div className="m-card-actions">{renderActionButtons()}</div>
            </div>
            {screen === 'login' && <p className="m-tagline">{t.tagline}</p>}
          </div>
          <MobileLogin
            active={screen === 'login'}
            t={t}
            authenticated={Boolean(authenticated)}
            onAuthenticated={showSuccess}
            onGoogle={() => setSocial({ provider: 'google', mode: 'login' })}
            onTelegram={() => setSocial({ provider: 'telegram', mode: 'login' })}
          />
          <RegisterScreen
            sms={sms}
            active={screen === 'register'}
            t={t}
            onGoogle={() => setSocial({ provider: 'google', mode: 'register' })}
            onTelegram={() => setSocial({ provider: 'telegram', mode: 'register' })}
            onLegal={setLegal}
            onRequested={(details, id) => begin(details, id, false)}
          />
          <ForgotScreen sms={sms} active={screen === 'forgot'} t={t} onRequested={(details, id) => begin(details, id, true)} />
          <VerifyScreen
            channel="email"
            active={screen === 'verify-email'}
            t={t}
            masked={masks.email}
            recoveryFlow={recoveryFlow}
            challenge={challenge} onReset={setResetToken}
          />
          <VerifyScreen
            channel="phone"
            active={screen === 'verify-phone'}
            t={t}
            masked={masks.phone}
            recoveryFlow={recoveryFlow}
            challenge={challenge} onReset={setResetToken}
          />
          <ResetScreen resetToken={resetToken} active={screen === 'reset'} t={t} />
        </section>
      </main>

      {legal && <Legal title={legal} t={t} close={() => setLegal('')} />}
      {social?.provider === 'telegram' ? (
        telegramInitData ? (
          <TelegramMiniAppDialog data={telegramInitData} lang={lang} mode={social.mode}
            close={() => setSocial(null)} onAuthenticated={showSuccess} />
        ) : (
          <TelegramBotDialog lang={lang} mode={social.mode} close={() => setSocial(null)}
            onRegister={openRegister} onSignIn={openSignIn} onAuthenticated={showSuccess} />
        )
      ) : social && (
        <ProviderDialog
          provider={social.provider}
          mode={social.mode}
          lang={lang}
          close={() => setSocial(null)}
          onRegister={openRegister}
          onSignIn={openSignIn}
          onAuthenticated={showSuccess}
        />
      )}
    </div>
  );
}
