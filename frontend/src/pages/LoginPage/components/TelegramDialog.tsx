import { useEffect, useRef, useState } from 'react';
import { TelegramIcon } from './SocialAuthRow';

const BOT = String(import.meta.env.VITE_TELEGRAM_BOT ?? '').trim().replace(/^@/, '');
const telegramLoginUrl = () => `https://t.me/${encodeURIComponent(BOT)}?start=login`;

interface TelegramDialogProps {
  open: boolean;
  onClose: () => void;
}

/** The "Continue with Telegram" dialog. Opens the Telegram bot if configured. */
export function TelegramDialog({ open, onClose }: TelegramDialogProps) {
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
    if (BOT) {
      setDone(true);
      window.open(telegramLoginUrl(), '_blank', 'noopener,noreferrer');
      return undefined;
    }
    const timer = setTimeout(() => setDone(true), 700);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <dialog
      className="oauth-dialog telegram-dialog"
      id="telegramDialog"
      ref={dialogRef}
      aria-labelledby="telegramTitle"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <button className="dialog-close" type="button" aria-label="Close Telegram authentication" onClick={onClose}>
        ×
      </button>
      <span className="oauth-badge" aria-hidden="true">
        <TelegramIcon />
      </span>
      <span className="oauth-kicker">TELEGRAM LOGIN</span>
      <h2 id="telegramTitle">{BOT ? 'Continue in Telegram' : done ? 'Integration Required' : 'Connecting to Telegram'}</h2>
      {!done && !BOT && (
        <>
          <p>Preparing the Telegram login handoff…</p>
          <div className="oauth-progress" aria-hidden="true">
            <span />
          </div>
        </>
      )}
      {done && BOT && (
        <div className="oauth-result">
          <strong>Opening @{BOT} in Telegram.</strong>
          <span>Tap Start in Telegram to finish connecting your account to Chrok.</span>
          <div className="oauth-actions">
            <a className="button primary" href={telegramLoginUrl()} target="_blank" rel="noopener noreferrer">
              Open Telegram
            </a>
            <button className="button google" type="button" onClick={onClose}>
              Return to Chrok
            </button>
          </div>
        </div>
      )}
      {done && !BOT && (
        <div className="oauth-result">
          <strong>Telegram Login isn’t connected yet.</strong>
          <span>You can sign in or create an account right now with your email or phone number.</span>
          <button className="button primary" type="button" onClick={onClose}>
            Return to Chrok
          </button>
        </div>
      )}
    </dialog>
  );
}
