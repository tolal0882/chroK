import type { AuthCopy } from '../authCopy';
import './accountDialogs.css';

interface AccountAgreementProps {
  id: string;
  checked: boolean;
  disabled?: boolean;
  t: AuthCopy;
  errorId?: string;
  onChange: (checked: boolean) => void;
  onLegal: (title: string) => void;
}

export function AccountAgreement({ id, checked, disabled, t, errorId, onChange, onLegal }: AccountAgreementProps) {
  const textId = `${id}-label`;
  return (
    <div className="account-agreement">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-labelledby={textId}
        aria-describedby={errorId}
        aria-invalid={errorId ? true : undefined}
        onChange={(event) => onChange(event.target.checked)}
      />
      <div id={textId}>
        <label htmlFor={id}>{t.agreePrefix}</label>{' '}
        <button type="button" onClick={() => onLegal(t.termsName)}>{t.termsName}</button>{' '}
        {t.agreeAnd}{' '}
        <button type="button" onClick={() => onLegal(t.privacyName)}>{t.privacyName}</button>
        {t.agreeEnd}
      </div>
    </div>
  );
}
