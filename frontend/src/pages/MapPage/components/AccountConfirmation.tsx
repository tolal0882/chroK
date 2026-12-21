import { useRef, useState, type ReactNode } from 'react';
import { authCopyFor } from '../../LoginPage/authCopy';
import { AccountModal } from '../../LoginPage/components/Accounts';
import { useLocale } from '../ViewContext';

interface AccountConfirmationProps {
  title: string;
  description: string;
  confirmLabel: string;
  mark?: ReactNode;
  glass?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<string | null>;
}

export function AccountConfirmation({ title, description, confirmLabel, mark, glass, onClose, onConfirm }: AccountConfirmationProps) {
  const { copy, lang } = useLocale();
  const cancel = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    const failure = await onConfirm();
    if (failure) {
      setError(failure);
      setPending(false);
    } else onClose();
  };

  return (
    <AccountModal title={title} description={description} mark={mark} closeLabel={authCopyFor(lang).closeDialog}
      close={onClose} dismissible={!pending} initialFocus={cancel} glass={glass}>
      {error && <p className="account-provider-feedback" role="alert">{error}</p>}
      <div className="account-confirm-actions" aria-busy={pending}>
        <button type="button" ref={cancel} disabled={pending} onClick={onClose}>{copy.cancelAction}</button>
        <button type="button" className="account-confirm-danger" disabled={pending} onClick={confirm}>
          {pending ? copy.accountUpdating : confirmLabel}
        </button>
      </div>
    </AccountModal>
  );
}
