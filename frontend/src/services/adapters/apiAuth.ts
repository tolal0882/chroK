import { CONFIG } from '../../config';
import { isTelegramWebFrame } from '../../lib/platform/telegramMiniApp';
import { readSession } from '../session';
import type { AuthAdapter, AuthResult } from '../authTypes';

export const version = '2026-12-20';
const proxied = import.meta.env.PROD && CONFIG.apiBaseUrl === 'https://chork-v2-production.up.railway.app';
const base = proxied ? '' : CONFIG.apiBaseUrl;
export const usesSessionCookie = () => proxied && !isTelegramWebFrame();
export const providers = () => fetch(base + '/auth/providers').then(r => r.json());

export async function authRequest(path: string, body?: unknown, signal?: AbortSignal): Promise<AuthResult> {
  const token = readSession()?.accessToken;
  // Telegram Web embeds Chrok cross-site, where the first-party session cookie cannot be relied on.
  const embedded = isTelegramWebFrame();
  try {
    const res = await fetch(base + '/auth/' + path, {
      method: body ? 'POST' : 'GET',
      credentials: embedded ? 'omit' : 'same-origin',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Chrok-Auth': '1',
        'X-Chrok-Session': usesSessionCookie() ? 'cookie' : 'bearer',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) return { ok: false, code: data.code || data.detail };
    if (data.reset_token) return { ok: true, resetToken: data.reset_token };
    if (data.challenge) return { ok: true, challenge: data.challenge };
    if (path === 'telegram/start') return { ok: true, telegram: data.telegram };
    if (Array.isArray(data.placeLabels)) return { ok: true, placeLabels: data.placeLabels };
    if (typeof data.botPrompted === 'boolean') return { ok: true, botPrompted: data.botPrompted };
    if (Array.isArray(data.reminders)) return { ok: true, reminders: data.reminders };
    if (data.account) return { ok: true, account: data.account };
    if (['login', 'verify', 'social', 'telegram/finish', 'telegram/mini-app'].includes(path)) {
      return { ok: true, session: { mode: 'user', startedAt: new Date().toISOString(), accessToken: data.access_token } };
    }
    return { ok: true };
  } catch {
    return { ok: false, code: 'network_error' };
  }
}

export const apiAuth: AuthAdapter = {
  signIn: credentials => authRequest('login', credentials),
  register: details => authRequest('register', {
    full_name: details.fullName, username: details.username,
    email: details.email, phone: details.phone, password: details.password,
    consent: details.consent,
  }),
  requestRecovery: target => authRequest('recover', target),
  verifyCode: payload => authRequest('verify', { code: payload.code, challenge: payload.target }),
  resetPassword: payload => authRequest('reset', { secret: payload.secret, reset_token: payload.resetToken }),
  signInWithGoogle: async () => ({ ok: false, code: 'credential_required' }),
};
