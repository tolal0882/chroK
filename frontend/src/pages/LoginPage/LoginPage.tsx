import { lazy, Suspense, useEffect, useState } from 'react';
import { useTheme } from '../../hooks/useTheme';
import mobileCss from './mobile/mobileLogin.css?inline';
import { authCopyFor } from './authCopy';
import { CambodiaFlag, UkFlag } from './components/FlagIcons';
import { LoginArt } from './components/LoginArt';
import { ChrokLogo, MobileLogin } from './mobile/MobileLogin';
import { getPreference, setPreference } from '../../lib/platform/preferences';
import type { Lang } from '../../types';
import { useAuthScreen } from './useAuthScreen';
import { emailOK, phoneDigits } from './validation';

const GoogleDialog = lazy(() => import('./components/GoogleDialog').then((m) => ({ default: m.GoogleDialog })));
const TelegramDialog = lazy(() => import('./components/TelegramDialog').then((m) => ({ default: m.TelegramDialog })));
const ForgotScreen = lazy(() => import('./screens/ForgotScreen').then((m) => ({ default: m.ForgotScreen })));
const RegisterScreen = lazy(() => import('./screens/RegisterScreen').then((m) => ({ default: m.RegisterScreen })));
const ResetScreen = lazy(() => import('./screens/ResetScreen').then((m) => ({ default: m.ResetScreen })));
const VerifyScreen = lazy(() => import('./screens/VerifyScreen').then((m) => ({ default: m.VerifyScreen })));

const DEFAULT_MASKS = { email: 'yo•••@example.com', phone: '+855 •• ••• 482' };

function maskEmail(email: string): string {
  const [name, domain] = email.trim().split('@');
  return `${name.slice(0, 2)}${'•'.repeat(Math.min(3, Math.max(1, name.length - 2)))}@${domain}`;
}

interface LoginPageProps {
  onClose?: () => void;
}

/** The sign-in, register, recovery and verification screens. */
export function LoginPage({ onClose }: LoginPageProps) {
  const screen = useAuthScreen();
  const [lang, setLang] = useState<Lang>(() => (getPreference('lang', 'en') === 'km' ? 'km' : 'en'));
  const t = authCopyFor(lang);
  const theme = useTheme();
  const [googleOpen, setGoogleOpen] = useState(false);
  const [telegramOpen, setTelegramOpen] = useState(false);
  const [recoveryFlow, setRecoveryFlow] = useState(false);
  const [masks, setMasks] = useState(DEFAULT_MASKS);
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);

  const toggleLang = () => {
    setLang((current) => {
      const next: Lang = current === 'en' ? 'km' : 'en';
      setPreference('lang', next);
      return next;
    });
  };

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
    if (!onClose || googleOpen || telegramOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, googleOpen, telegramOpen]);

  const notify = (message: string) => {
    const id = Date.now();
    setToasts((current) => [...current, { id, message }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4200);
  };

  const onRecovery = ({ email, phone }: { email: string; phone: string }) => {
    setRecoveryFlow(true);
    const digits = phoneDigits(phone);
    setMasks({
      email: emailOK(email) ? maskEmail(email) : DEFAULT_MASKS.email,
      phone: digits ? `+855 •• ••• ${digits.slice(-3).padStart(3, '•')}` : DEFAULT_MASKS.phone,
    });
  };

  return (
    <div className="login-page" data-theme={theme.theme} lang={lang}>
      <style>{mobileCss}</style>
      <LoginArt theme={theme.theme} />

      <div className="m-top-controls">
        {onClose && (
          <button
            type="button"
            className="m-back-btn"
            onClick={onClose}
            aria-label={t.backToMap}
            title={t.backToMap}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            <span>{t.map}</span>
          </button>
        )}
        <div className="m-top-actions">
          <button
            type="button"
            className="m-theme-toggle m-icon-btn"
            onClick={theme.toggle}
            aria-label={theme.isDark ? t.themeToLight : t.themeToDark}
            title={theme.isDark ? t.themeToLight : t.themeToDark}
          >
            <span className="m-icon-stack" aria-hidden="true">
              <svg className={`m-sun${theme.isDark ? ' is-active' : ''}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
              <svg className={`m-moon${!theme.isDark ? ' is-active' : ''}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="m-lang-toggle m-icon-btn"
            onClick={toggleLang}
            aria-label={lang === 'en' ? t.switchToKm : t.switchToEn}
            title={lang === 'en' ? t.switchToKm : t.switchToEn}
          >
            <span className="m-flag-stack" aria-hidden="true">
              <span className={`m-flag${lang === 'km' ? ' is-active' : ''}`}>
                <CambodiaFlag />
              </span>
              <span className={`m-flag${lang === 'en' ? ' is-active' : ''}`}>
                <UkFlag />
              </span>
            </span>
          </button>
        </div>
      </div>

      {screen === 'login' ? (
        <MobileLogin
          t={t}
          onGuest={onClose}
          onGoogle={() => setGoogleOpen(true)}
          onTelegram={() => setTelegramOpen(true)}
        />
      ) : (
        <>
          <main className="m-login" id="authMain">
            <section className="m-card m-card-auth">
              <div className="m-brand">
                <ChrokLogo />
              </div>
              <Suspense fallback={null}>
                <RegisterScreen
                  active={screen === 'register'}
                  t={t}
                  onGoogle={() => setGoogleOpen(true)}
                  onTelegram={() => setTelegramOpen(true)}
                  onLegal={(name) => notify(t.legalNotConnected(name))}
                />
                <ForgotScreen active={screen === 'forgot'} t={t} onRequested={onRecovery} />
                <VerifyScreen
                  channel="email"
                  active={screen === 'verify-email'}
                  t={t}
                  masked={masks.email}
                  recoveryFlow={recoveryFlow}
                  onResend={() => notify(t.verifyEmailResent)}
                />
                <VerifyScreen
                  channel="phone"
                  active={screen === 'verify-phone'}
                  t={t}
                  masked={masks.phone}
                  recoveryFlow={recoveryFlow}
                  onResend={() => notify(t.verifyPhoneResent)}
                />
                <ResetScreen active={screen === 'reset'} t={t} />
              </Suspense>
            </section>
          </main>

          <div className="toast-region" id="toastRegion" aria-live="polite">
            {toasts.map((toast) => (
              <div className="toast" key={toast.id}>
                {toast.message}
              </div>
            ))}
          </div>
        </>
      )}

      {googleOpen && (
        <Suspense fallback={null}>
          <GoogleDialog open={googleOpen} t={t} onClose={() => setGoogleOpen(false)} />
        </Suspense>
      )}
      {telegramOpen && (
        <Suspense fallback={null}>
          <TelegramDialog open={telegramOpen} t={t} onClose={() => setTelegramOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
