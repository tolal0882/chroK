import { useState } from 'react';
import { authService } from '../../../services/authService';
import type { AuthCopy } from '../authCopy';
import { PasswordField } from '../components/Field';
import { PasswordStrength } from '../components/PasswordStrength';
import { StatusBanner, type Status } from '../components/StatusBanner';
import { PrimaryButton, ScreenHead, ScreenSection } from '../components/ScreenSection';
import { useDelayedSubmit, useForm } from '../useForm';
import { passwordOK } from '../validation';

export function ResetScreen({ active, t, resetToken }: { resetToken: string; active: boolean; t: AuthCopy }) {
  const [status, setStatus] = useState<Status | null>(null);
  const { loading, run } = useDelayedSubmit();
  const form = useForm(
    { password: '', confirm: '' },
    (values) => {
      const same = Boolean(values.confirm) && values.confirm === values.password;
      return {
        password: { error: passwordOK(values.password) ? '' : t.errStrongPassword },
        confirm: { error: same ? '' : t.errMismatch, hint: same ? t.hintMatch : '' },
      };
    },
    ['confirm'],
  );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const invalid = form.validate();
    if (invalid) {
      document.getElementById(invalid === 'password' ? 'resetPassword' : 'resetConfirm')?.focus();
      return;
    }
    run(async () => {
      const result = await authService.resetPassword({ secret: form.values.password, resetToken });
      if (!result.ok) {
        setStatus({ kind: 'error', content: document.documentElement.lang === 'km'
          ? 'សូមស្នើសុំលេខកូដថ្មី។' : 'Reset failed. Request a new code.' });
        return;
      }
      form.clear('password');
      form.clear('confirm');
      setStatus({
        kind: 'success',
        content: <strong>{t.resetSuccess}</strong>,
      });
      window.setTimeout(() => {
        setStatus(null);
        window.location.hash = '#login';
      }, 1100);
    });
  };

  return (
    <ScreenSection name="reset" titleId="resetTitle" active={active}>
      <ScreenHead titleId="resetTitle" kicker={t.resetKicker} title={t.resetTitle} icon="✦">
        <p>{t.resetSubtitle}</p>
      </ScreenHead>
      <form id="resetForm" noValidate onSubmit={submit}>
        <PasswordField id="resetPassword" label={t.newPasswordLabel} showLabel={t.showPassword} hideLabel={t.hidePassword} autoComplete="new-password" placeholder={t.newPasswordPlaceholder} value={form.values.password} message={form.messages.password} onChange={(v) => form.set('password', v)} />
        <PasswordStrength value={form.values.password} t={t} />
        <PasswordField id="resetConfirm" label={t.confirmNewPasswordLabel} showLabel={t.showPassword} hideLabel={t.hidePassword} autoComplete="new-password" placeholder={t.confirmPasswordPlaceholder} value={form.values.confirm} message={form.messages.confirm} onChange={(v) => form.set('confirm', v)} />
        <StatusBanner id="resetStatus" status={status} />
        <PrimaryButton label={t.resetBtn} loading={loading} />
        <p className="switch-copy">
          <a href="#login">{t.returnToSignIn}</a>
        </p>
      </form>
    </ScreenSection>
  );
}
