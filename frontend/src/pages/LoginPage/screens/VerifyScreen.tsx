import { useEffect, useRef, useState } from 'react';
import type { AuthCopy } from '../authCopy';
import { OtpInput } from '../components/OtpInput';
import { authRequest } from '../../../services/adapters/apiAuth';
import { authService } from '../../../services/authService';
import { deliveryError } from '../deliveryError';
import { PrimaryButton, ScreenHead, ScreenSection } from '../components/ScreenSection';

const RESEND_SECONDS = 60;

interface VerifyScreenProps {
  channel: 'email' | 'phone';
  active: boolean;
  t: AuthCopy;
  /** Masked destination shown in the intro, such as yo•••@example.com. */
  masked: string;
  recoveryFlow: boolean;
  challenge: string;
  onReset: (token: string) => void;
}

export function VerifyScreen({ channel, active, t, masked, recoveryFlow, challenge, onReset }: VerifyScreenProps) {
  const copy =
    channel === 'email'
      ? {
          name: 'verify-email' as const,
          titleId: 'verifyEmailTitle',
          icon: '✉',
          kicker: t.verifyEmailKicker,
          title: t.verifyEmailTitle,
          lead: t.verifyEmailLead,
          note: t.verifyEmailNote,
          group: t.verifyEmailGroup,
          submit: t.verifyEmailSubmit,
          other: t.verifyEmailOther,
        }
      : {
          name: 'verify-phone' as const,
          titleId: 'verifyPhoneTitle',
          icon: '⌁',
          kicker: t.verifyPhoneKicker,
          title: t.verifyPhoneTitle,
          lead: t.verifyPhoneLead,
          note: t.verifyPhoneNote,
          group: t.verifyPhoneGroup,
          submit: t.verifyPhoneSubmit,
          other: t.verifyPhoneOther,
        };
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [message, setMessage] = useState('');
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const [busy, setBusy] = useState(false);
  const firstInput = useRef<HTMLDivElement>(null);
  const [deadline, setDeadline] = useState(0);

  useEffect(() => {
    setDeadline(Date.now() + RESEND_SECONDS * 1000);
    setDigits(Array(6).fill(''));
    setMessage('');
  }, [challenge]);

  useEffect(() => {
    if (!active) return;
    if (!challenge) {
      window.location.hash = '#login';
      return;
    }
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [active, deadline, challenge]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (digits.join('').length !== 6) {
      setMessage(t.errOtpDigits);
      firstInput.current?.querySelector('input')?.focus();
      return;
    }
    setBusy(true);
    const result = await authService.verifyCode({ code: digits.join(''), target: challenge });
    setBusy(false);
    if (result.ok && result.resetToken) {
      onReset(result.resetToken);
      window.location.hash = '#reset';
    } else if (result.ok && result.session) {
      authService.startSession(result.session);
    } else {
      setDigits(Array(6).fill(''));
      setMessage(result.code === 'already_exists' ? t.registerExists(channel) :
        document.documentElement.lang === 'km' ? 'លេខកូដមិនត្រឹមត្រូវ ឬផុតកំណត់។' : 'Invalid or expired code.');
      firstInput.current?.querySelector('input')?.focus();
    }
  };

  const resend = async () => {
    setBusy(true);
    const result = await authRequest('resend', { challenge });
    setBusy(false);
    if (!result.ok) return setMessage(deliveryError(result.code, t));
    setDigits(Array(6).fill(''));
    setMessage('');
    setDeadline(Date.now() + RESEND_SECONDS * 1000);
  };

  return (
    <ScreenSection name={copy.name} titleId={copy.titleId} active={active}>
      <ScreenHead titleId={copy.titleId} kicker={copy.kicker} title={copy.title} icon={copy.icon} iconClass="mail" className="centered">
        <p>
          {copy.lead} <strong>{masked}</strong>.
        </p>
      </ScreenHead>
      <form className="verify-form" noValidate onSubmit={submit}>
        <div className="prototype-note">
          <i>i</i>
          <span>{copy.note}</span>
        </div>
        <div ref={firstInput}>
          <OtpInput label={copy.group} digits={digits} onChange={setDigits} />
        </div>
        <span className="field-message standalone otp-message">{message}</span>
        <div className="resend">
          {t.didntReceive}{' '}
          <button type="button" disabled={busy || seconds > 0} onClick={resend}>
            {seconds > 0 ? t.resendIn(seconds) : t.resendCode}
          </button>
        </div>
        <PrimaryButton loading={busy} label={copy.submit} />
        <p className="switch-copy">
          <a href={recoveryFlow ? "#forgot" : "#register"}>{copy.other}</a>
        </p>
      </form>
    </ScreenSection>
  );
}
