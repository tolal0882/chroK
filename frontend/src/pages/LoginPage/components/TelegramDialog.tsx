import { useEffect, useRef, useState } from 'react';
import type { AuthCopy } from '../authCopy';
import { TelegramIcon } from './SocialAuthRow';

const BOT = String(import.meta.env.VITE_TELEGRAM_BOT ?? '').trim().replace(/^@/, '');
const telegramLoginUrl = () => `https://t.me/${encodeURIComponent(BOT)}?start=login`;

interface TelegramDialogProps {
  open: boolean;
  onClose: () => void;
  t: AuthCopy;
}

/** The "Continue with Telegram" dialog. Opens the Telegram bot if configured. */
export function TelegramDialog({ open, onClose, t }: TelegramDialogProps) {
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
      <button className="dialog-close" type="button" aria-label={t.telegramCloseAria} onClick={onClose}>
        ×
      </button>
      <span className="oauth-badge" aria-hidden="true">
        <TelegramIcon />
      </span>
      <span className="oauth-kicker">{t.telegramKicker}</span>
      <h2 id="telegramTitle">{BOT ? t.telegramReadyTitle : done ? t.telegramDoneTitle : t.telegramConnectingTitle}</h2>
      {!done && !BOT && (
        <>
          <p>{t.telegramConnectingDesc}</p>
          <div className="oauth-progress" aria-hidden="true">
            <span />
          </div>
        </>
      )}
      {done && BOT && (
        <div className="oauth-result">
          <strong>{t.telegramOpeningStrong(BOT)}</strong>
          <span>{t.telegramOpeningDesc}</span>
          <div className="oauth-actions">
            <a className="button primary" href={telegramLoginUrl()} target="_blank" rel="noopener noreferrer">
              {t.openTelegram}
            </a>
            <button className="button google" type="button" onClick={onClose}>
              {t.returnToChrok}
            </button>
          </div>
        </div>
      )}
      {done && !BOT && (
        <div className="oauth-result">
          <strong>{t.telegramDoneStrong}</strong>
          <span>{t.telegramDoneDesc}</span>
          <button className="button primary" type="button" onClick={onClose}>
            {t.returnToChrok}
          </button>
        </div>
      )}
    </dialog>
  );
}
