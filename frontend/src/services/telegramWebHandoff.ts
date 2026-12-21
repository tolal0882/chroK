import type { AuthResult } from './authTypes';

const key = 'chrok-telegram-handoff';

export interface TelegramWebHandoff {
  attempt: NonNullable<AuthResult['telegram']>;
  expiresAt: number;
  mode: 'login' | 'register';
}

export function readTelegramWebHandoff(): TelegramWebHandoff | null {
  try {
    const handoff = JSON.parse(sessionStorage.getItem(key) ?? 'null') as TelegramWebHandoff | null;
    if (!handoff) return null;
    if (handoff.expiresAt > Date.now() && typeof handoff.attempt?.url === 'string' &&
      /^[A-Za-z0-9_-]{43}$/.test(handoff.attempt.verifier) &&
      (handoff.mode === 'login' || handoff.mode === 'register')) return handoff;
    saveTelegramWebHandoff(null);
    return null;
  } catch {
    return null;
  }
}

export function saveTelegramWebHandoff(handoff: TelegramWebHandoff | null): void {
  try {
    if (handoff) sessionStorage.setItem(key, JSON.stringify(handoff));
    else sessionStorage.removeItem(key);
  } catch {
    // The open tab can still complete the handoff when storage is unavailable.
  }
}
