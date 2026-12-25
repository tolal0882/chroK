import { useState } from 'react';
import { authService } from '../../../services/authService';
import type { Session } from '../../../services/session';
import type { AuthCopy } from '../authCopy';
import { SocialAuthRow } from '../components/SocialAuthRow';
import { useDelayedSubmit } from '../useForm';
import { emailOK, phoneOK } from '../validation';

/** CHROK wordmark locked to brand blue across both day and night modes. */
export function ChrokLogo({ className = 'm-logo' }: { className?: string }) {
  return <img className={className} src={`${import.meta.env.BASE_URL}chrok-logo.svg`} alt="CHROK" />;
}
const icon = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

/** Phone-landscape feature summary card rendered alongside the login card. */
export function MobileLoginInfo({ t }: { t: AuthCopy }) {
  return (
    <aside className="m-info" aria-label="Chrok features">
      <ChrokLogo />
      <p className="m-info-tag">{t.tagline}</p>
      <div className="m-card-sep" aria-hidden="true" />
      <div className="m-info-row">
        <span className="m-info-ic" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0063fc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 7c1.7-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0" />
            <path d="M2 12c1.7-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0" />
            <path d="M2 17c1.7-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0" />
          </svg>
        </span>
        {t.infoFlood}
      </div>
      <div className="m-info-row">
        <span className="m-info-ic" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0063fc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </span>
        {t.infoForecast}
      </div>
      <div className="m-info-row">
        <span className="m-info-ic" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0063fc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 3 3 10.5l7.5 3 3 7.5z" />
            <path d="m10.5 13.5 4-4" />
          </svg>
        </span>
        {t.infoRoutes}
      </div>
    </aside>
  );
}

interface MobileLoginProps {
  active?: boolean;
  onGoogle?: () => void;
  onTelegram?: () => void;
  authenticated: boolean;
  onAuthenticated: (session: Session) => void;
  t: AuthCopy;
}

/** Sign-in screen section mounted inside the persistent auth card shell. */
export function MobileLogin({ active = true, onGoogle, onTelegram, t, authenticated, onAuthenticated }: MobileLoginProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [errors, setErrors] = useState<{ identifier?: string; password?: string }>({});
  const [status, setStatus] = useState('');
  const { loading, run } = useDelayedSubmit();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (authenticated) return;
    const value = identifier.trim();
    const method = emailOK(value) ? 'email' : phoneOK(value) ? 'phone' : null;
    const next = {
      identifier: method ? undefined : t.errIdentifier,
      password: password ? undefined : t.errPassword,
    };
    setErrors(next);
    if (!method || !password) return;
    const credentials = { method, identifier: value, secret: password } as const;
    setPassword('');
    run(async () => {
      const result = await authService.signIn(credentials);
      if (result.ok && result.session) {
        onAuthenticated(result.session);
      } else {
        setStatus(t.loginFailed);
      }
    });
  };

  return (
    <section
      className={`screen${active ? ' active' : ''}`}
      data-screen="login"
      aria-labelledby="mobileLoginTitle"
      hidden={!active}
    >
      <form className="m-form" onSubmit={submit} noValidate>
            <div className="m-head">
              <div className="m-head-row">
                <h1 id="mobileLoginTitle" tabIndex={-1}>{t.loginTitle}</h1>
                <a className="m-forgot-inline" href="#forgot">{t.forgotPassword}</a>
              </div>
            </div>
            <label className="m-field">
              <span className="m-label">{t.emailOrPhone}</span>
              <span className={`m-input${errors.identifier ? ' bad' : ''}`}>
                <input
                  type="text"
                  inputMode="email"
                  autoComplete="username"
                  placeholder={t.emailOrPhonePlaceholder}
                  aria-label={t.emailOrPhone}
                  aria-invalid={Boolean(errors.identifier)}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </span>
              {errors.identifier && <span className="m-err">{errors.identifier}</span>}
            </label>
            <div className="m-field">
              <div className="m-label-row">
                <label className="m-label" htmlFor="mLoginPassword">{t.password}</label>
                <a href="#forgot">{t.forgotPassword}</a>
              </div>
              <span className={`m-input${errors.password ? ' bad' : ''}`}>
                <input
                  id="mLoginPassword"
                  type={shown ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder={t.passwordPlaceholder}
                  aria-label={t.password}
                  aria-invalid={Boolean(errors.password)}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button className="m-eye" type="button" aria-label={shown ? t.hidePassword : t.showPassword} onClick={() => setShown((v) => !v)}>
                  <svg {...icon}>
                    {shown ? (
                      <path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4.3-1" />
                    ) : (
                      <>
                        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                        <circle cx="12" cy="12" r="3" />
                      </>
                    )}
                  </svg>
                </button>
              </span>
              {errors.password && <span className="m-err">{errors.password}</span>}
            </div>
            <button className="m-primary" type="submit" disabled={loading || authenticated} data-success={authenticated || undefined}>
              {authenticated ? t.signedInButton : loading ? t.loggingIn : t.loginTitle}
            </button>
            {(authenticated || status) && (
              <p className="m-status" role="status">
                {authenticated ? t.loginSuccess : status}
              </p>
            )}
            <SocialAuthRow
              onGoogle={authenticated ? undefined : onGoogle}
              onTelegram={authenticated ? undefined : onTelegram}
              label={t.orContinueWith}
              googleLabel={t.google}
              telegramLabel={t.telegram}
              googleAriaLabel={t.continueWithGoogle}
              telegramAriaLabel={t.continueWithTelegram}
            />
            <div className="m-new">
              {t.newToChrok} <a href="#register">{t.createAccountLink}</a>
            </div>
      </form>
    </section>
  );
}
