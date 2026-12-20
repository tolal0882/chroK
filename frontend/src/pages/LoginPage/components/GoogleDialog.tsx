import { useEffect, useRef, useState } from 'react';
import { authService } from '../../../services/authService';
import type { AuthCopy } from '../authCopy';
import { GoogleIcon } from './SocialAuthRow';

interface GoogleDialogProps {
  open: boolean;
  onClose: () => void;
  t: AuthCopy;
}

/** The "Continue with Google" dialog. Until OAuth exists it reports that. */
export function GoogleDialog({ open, onClose, t }: GoogleDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    if (!open) {
      if (dialog.open) dialog.close();
      return undefined;
    }
    setDone(false);
    if (!dialog.open) dialog.showModal();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    authService.signInWithGoogle().then(() => {
      timer = setTimeout(() => !cancelled && setDone(true), 700);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open]);

  return (
    <dialog
      className="oauth-dialog google-dialog"
      id="googleDialog"
      ref={dialogRef}
      aria-labelledby="googleTitle"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <button className="dialog-close" type="button" aria-label={t.googleCloseAria} onClick={onClose}>
        ×
      </button>
      <span className="oauth-badge" aria-hidden="true">
        <GoogleIcon />
      </span>
      <span className="oauth-kicker">{t.googleKicker}</span>
      <h2 id="googleTitle">{done ? t.googleDoneTitle : t.googleConnectingTitle}</h2>
      {!done && (
        <>
          <p>{t.googleConnectingDesc}</p>
          <div className="oauth-progress" aria-hidden="true">
            <span />
          </div>
        </>
      )}
      {done && (
        <div className="oauth-result">
          <strong>{t.googleDoneStrong}</strong>
          <span>{t.googleDoneDesc}</span>
          <button className="button primary" type="button" onClick={onClose}>
            {t.returnToChrok}
          </button>
        </div>
      )}
    </dialog>
  );
}
