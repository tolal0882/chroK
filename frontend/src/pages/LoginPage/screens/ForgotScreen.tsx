import { useState } from 'react';
import { deliveryError } from '../deliveryError';
import { authService } from '../../../services/authService';
import type { AuthCopy } from '../authCopy';
import { Field, PhoneField } from '../components/Field';
import { Segment } from '../components/Segment';
import { StatusBanner, type Status } from '../components/StatusBanner';
import { PrimaryButton, ScreenHead, ScreenSection } from '../components/ScreenSection';
import { useDelayedSubmit, useForm } from '../useForm';
import { emailOK, phoneOK } from '../validation';

type Method = 'email' | 'phone';

interface ForgotScreenProps {
  sms: boolean;
  active: boolean;
  t: AuthCopy;
  /** Called with the typed email and phone so the verify screens can show masked copies. */
  onRequested: (target: { email: string; phone: string }, challenge: string) => void;
}

export function ForgotScreen({ sms, active, t, onRequested }: ForgotScreenProps) {
  const [method, setMethod] = useState<Method>('email');
  const [status, setStatus] = useState<Status | null>(null);
  const { loading, run } = useDelayedSubmit();
  const methods: { value: Method; label: string }[] = [
    { value: 'email', label: t.emailTab },
    { value: 'phone', label: t.phoneTab },
  ];
  const form = useForm({ email: '', phone: '' }, (values) =>
    method === 'email'
      ? { email: { error: emailOK(values.email) ? '' : t.errEmail } }
      : { phone: { error: phoneOK(values.phone) ? '' : t.errPhone } },
  );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const invalid = form.validate();
    if (invalid) {
      document.getElementById(invalid === 'email' ? 'recoveryEmail' : 'recoveryPhone')?.focus();
      return;
    }
    const target = method === 'email' ? form.values.email : form.values.phone;
    run(async () => {
      const result = await authService.requestRecovery({ method, target });
      if (!result.ok || !result.challenge) {
        setStatus({ kind: 'error', content: deliveryError(result.code, t) });
        return;
      }
      onRequested(form.values, result.challenge);
      setStatus({
        kind: 'success',
        content: <strong>{t.codeSentStatus}</strong>,
      });
      window.setTimeout(() => {
        setStatus(null);
        window.location.hash = `#verify-${method}`;
      }, 450);
    });
  };

  return (
    <ScreenSection name="forgot" titleId="forgotTitle" active={active}>
      <ScreenHead titleId="forgotTitle" kicker={t.forgotKicker} title={t.forgotTitle} icon="↗">
        <p>{t.forgotSubtitle}</p>
      </ScreenHead>
      <form id="forgotForm" noValidate onSubmit={submit}>
        {sms && <Segment value={method} label={t.recoveryMethodAria} options={methods} onChange={setMethod} />}
        {method === 'email' ? (
          <Field id="recoveryEmail" name="email" label={t.registeredEmail} type="email" autoComplete="email" placeholder={t.emailOrPhonePlaceholder} value={form.values.email} message={form.messages.email} onChange={(v) => form.set('email', v)} />
        ) : (
          <PhoneField codeId="recoveryCode" id="recoveryPhone" name="phone" label={t.registeredPhone} codeLabel={t.countryCodeLabel} codeAriaLabel={t.countryCodeAria} placeholder={t.phonePlaceholder} value={form.values.phone} message={form.messages.phone} onChange={(v) => form.set('phone', v)} />
        )}
        <StatusBanner id="forgotStatus" status={status} />
        <PrimaryButton label={t.sendCodeBtn} loading={loading} />
        <p className="switch-copy">
          <a href="#login">{t.returnToSignIn}</a>
        </p>
      </form>
    </ScreenSection>
  );
}
