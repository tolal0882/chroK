import { useState } from 'react';
import { version } from '../../../services/adapters/apiAuth';
import { deliveryError } from '../deliveryError';
import { authService } from '../../../services/authService';
import type { AuthCopy } from '../authCopy';
import { Field, PasswordField, PhoneField } from '../components/Field';
import { PasswordStrength } from '../components/PasswordStrength';
import { Segment } from '../components/Segment';
import { SocialAuthRow } from '../components/SocialAuthRow';
import { StatusBanner, type Status } from '../components/StatusBanner';
import { PrimaryButton, ScreenHead, ScreenSection } from '../components/ScreenSection';
import { useDelayedSubmit, useForm } from '../useForm';
import { emailOK, passwordOK, phoneOK } from '../validation';

type SignupMethod = 'email' | 'phone';

const FIELD_IDS = {
  fullName: 'fullName',
  username: 'username',
  email: 'registerEmail',
  phone: 'registerPhone',
  password: 'registerPassword',
  confirm: 'confirmPassword',
} as const;

interface RegisterScreenProps {
  sms: boolean;
  active: boolean;
  t: AuthCopy;
  onGoogle: () => void;
  onTelegram: () => void;
  onRequested: (details: { email: string; phone: string }, challenge: string) => void;
  onLegal: (document: string) => void;
}

export function RegisterScreen({ sms, active, t, onGoogle, onTelegram, onLegal, onRequested }: RegisterScreenProps) {
  const [method, setMethod] = useState<SignupMethod>('email');
  const [terms, setTerms] = useState(false);
  const [termsMessage, setTermsMessage] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const { loading, run } = useDelayedSubmit();
  const signupMethods: { value: SignupMethod; label: string }[] = [
    { value: 'email', label: t.emailTab },
    { value: 'phone', label: t.phoneTab },
  ];
  const form = useForm(
    { fullName: '', username: '', email: '', phone: '', password: '', confirm: '' },
    (values) => {
      const same = Boolean(values.confirm) && values.confirm === values.password;
      return {
        fullName: { error: values.fullName.trim().length >= 2 && values.fullName.trim().length <= 100 ? '' : t.errFullName },
        username: { error: /^[A-Za-z0-9_]{3,24}$/.test(values.username) ? '' : t.errUsername },
        ...(method === 'email'
          ? { email: { error: emailOK(values.email) ? '' : t.errEmail } }
          : { phone: { error: phoneOK(values.phone) ? '' : t.errPhone } }),
        password: { error: passwordOK(values.password) ? '' : t.errStrongPassword },
        confirm: { error: same ? '' : t.errMismatch, hint: same ? t.hintMatch : '' },
      };
    },
    ['confirm'],
  );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const invalid = form.validate();
    setTermsMessage(terms ? '' : t.errTerms);
    if (invalid || !terms) {
      if (invalid) document.getElementById(FIELD_IDS[invalid])?.focus();
      else document.getElementById('terms')?.focus();
      return;
    }
    const details = {
      fullName: form.values.fullName.trim(),
      username: form.values.username.trim(),
      email: method === 'email' ? form.values.email.trim() : '',
      phone: method === 'phone' ? form.values.phone.trim() : '',
      consent: version,
      password: form.values.password,
    };
    run(async () => {
      const result = await authService.register(details);
      if (result.ok && result.challenge) {
        form.clear('password');
        form.clear('confirm');
        setStatus(null);
        onRequested(details, result.challenge);
        window.location.hash = '#verify-' + method;
        return;
      }
      if (result.code === 'already_exists') {
        setStatus({
          kind: 'error',
          content: <strong>{t.registerExists(method)}</strong>,
        });
        return;
      }
      if (result.code === 'weak_password') {
        setStatus({
          kind: 'error',
          content: <strong>{t.registerWeakPassword}</strong>,
        });
        return;
      }
      setStatus({
        kind: 'error',
        content: <strong>{deliveryError(result.code, t)}</strong>,
      });
    });
  };

  return (
    <ScreenSection name="register" titleId="registerTitle" active={active}>
      <ScreenHead titleId="registerTitle" kicker={t.registerKicker} title={t.registerTitle} className="compact">
        <p>{t.registerSubtitle}</p>
      </ScreenHead>
      <form id="registerForm" noValidate onSubmit={submit}>
        <div className="field-grid">
          <Field id="fullName" name="fullName" label={t.fullName} autoComplete="name" placeholder={t.fullNamePlaceholder} value={form.values.fullName} message={form.messages.fullName} onChange={(v) => form.set('fullName', v)} />
          <Field id="username" name="username" label={t.username} autoComplete="username" placeholder={t.usernamePlaceholder} value={form.values.username} message={form.messages.username} onChange={(v) => form.set('username', v)} />
        </div>
        {sms && <Segment value={method} label={t.signupMethodAria} options={signupMethods} onChange={setMethod} />}
        {method === 'email' ? (
          <Field id="registerEmail" name="email" label={t.emailLabel} type="email" autoComplete="email" placeholder={t.emailOrPhonePlaceholder} value={form.values.email} message={form.messages.email} onChange={(v) => form.set('email', v)} />
        ) : (
          <PhoneField codeId="registerCode" id="registerPhone" name="phone" label={t.phoneLabel} codeLabel={t.countryCodeLabel} codeAriaLabel={t.countryCodeAria} autoComplete="tel-national" placeholder={t.phonePlaceholder} value={form.values.phone} message={form.messages.phone} onChange={(v) => form.set('phone', v)} />
        )}
        <PasswordField id="registerPassword" name="password" label={t.password} showLabel={t.showPassword} hideLabel={t.hidePassword} autoComplete="new-password" placeholder={t.newPasswordPlaceholder} value={form.values.password} message={form.messages.password} onChange={(v) => form.set('password', v)} />
        <PasswordStrength value={form.values.password} t={t} />
        <PasswordField id="confirmPassword" name="confirm" label={t.confirmPassword} showLabel={t.showPassword} hideLabel={t.hidePassword} autoComplete="new-password" placeholder={t.confirmPasswordPlaceholder} value={form.values.confirm} message={form.messages.confirm} onChange={(v) => form.set('confirm', v)} />
        <label className="check terms">
          <input id="terms" type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} />
          <span />
          <span>
            {t.agreePrefix}{' '}
            <button type="button" className="inline-link" onClick={() => onLegal(t.termsName)}>
              {t.termsName}
            </button>{' '}
            {t.agreeAnd}{' '}
            <button type="button" className="inline-link" onClick={() => onLegal(t.privacyName)}>
              {t.privacyName}
            </button>
            {t.agreeEnd}
          </span>
        </label>
        <span className="field-message standalone" id="termsMsg">
          {termsMessage}
        </span>
        <StatusBanner id="registerStatus" status={status} />
        <PrimaryButton label={t.createAccountBtn} loading={loading} />
        <SocialAuthRow
          onGoogle={onGoogle}
          onTelegram={onTelegram}
          label={t.orSignUpWith}
          googleLabel={t.google}
          telegramLabel={t.telegram}
          googleAriaLabel={t.continueWithGoogle}
          telegramAriaLabel={t.continueWithTelegram}
        />
        <p className="switch-copy">
          {t.alreadyHaveAccount} <a href="#login">{t.signInLink}</a>
        </p>
      </form>
    </ScreenSection>
  );
}
