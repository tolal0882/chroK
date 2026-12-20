import { lazy, Suspense, useEffect, useState } from 'react';
import mobileCss from './mobile/mobileLogin.css?inline';
import { AnimatedMapBg } from './components/AnimatedMapBg';
import { MobileLogin } from './mobile/MobileLogin';
import { useAuthScreen } from './useAuthScreen';
import { emailOK, phoneDigits } from './validation';

const GoogleDialog = lazy(() => import('./components/GoogleDialog').then((m) => ({ default: m.GoogleDialog })));
const ForgotScreen = lazy(() => import('./screens/ForgotScreen').then((m) => ({ default: m.ForgotScreen })));
const RegisterScreen = lazy(() => import('./screens/RegisterScreen').then((m) => ({ default: m.RegisterScreen })));
const ResetScreen = lazy(() => import('./screens/ResetScreen').then((m) => ({ default: m.ResetScreen })));
const VerifyScreen = lazy(() => import('./screens/VerifyScreen').then((m) => ({ default: m.VerifyScreen })));

const BASE = import.meta.env.BASE_URL;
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
  const [googleOpen, setGoogleOpen] = useState(false);
  const [recoveryFlow, setRecoveryFlow] = useState(false);
  const [masks, setMasks] = useState(DEFAULT_MASKS);
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);

  useEffect(() => {
    document.documentElement.lang = 'en';
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute('content');
    meta?.setAttribute('content', '#f3f6fb');
    return () => {
      if (previous) meta?.setAttribute('content', previous);
    };
  }, [screen]);

  useEffect(() => {
    if (!onClose || googleOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, googleOpen]);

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
    <>
      <style>{mobileCss}</style>
      <AnimatedMapBg />

      {onClose && (
        <button
          type="button"
          className="m-back-btn"
          onClick={onClose}
          aria-label="Back to map"
          title="Back to map"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span>Back</span>
        </button>
      )}

      {screen === 'login' ? (
        <MobileLogin onGuest={onClose} />
      ) : (
        <>
          <main className="m-login" id="authMain">
            <section className="m-card m-card-auth">
              <div className="m-brand">
                <img src={`${BASE}chrok-logo.png`} alt="CHROK" width={95} height={47} />
              </div>
              <div className="m-card-sep" aria-hidden="true" />
              <Suspense fallback={null}>
                <RegisterScreen
                  active={screen === 'register'}
                  onGoogle={() => setGoogleOpen(true)}
                  onLegal={(name) => notify(`${name} are not connected in this prototype.`)}
                />
                <ForgotScreen active={screen === 'forgot'} onRequested={onRecovery} />
                <VerifyScreen
                  channel="email"
                  active={screen === 'verify-email'}
                  masked={masks.email}
                  recoveryFlow={recoveryFlow}
                  onResend={() => notify('A new 6-digit verification code has been sent.')}
                />
                <VerifyScreen
                  channel="phone"
                  active={screen === 'verify-phone'}
                  masked={masks.phone}
                  recoveryFlow={recoveryFlow}
                  onResend={() => notify('A new 6-digit SMS verification code has been sent.')}
                />
                <ResetScreen active={screen === 'reset'} />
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
          {googleOpen && (
            <Suspense fallback={null}>
              <GoogleDialog open={googleOpen} onClose={() => setGoogleOpen(false)} />
            </Suspense>
          )}
        </>
      )}
    </>
  );
}
