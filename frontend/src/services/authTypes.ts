import type { PlaceLabel } from '../lib/placeLabels';
import type { Session } from './session';

export type Provider = 'google' | 'telegram';

export interface AccountProfile {
  displayName: string;
  connections: Partial<Record<Provider, string>>;
}

export type ReminderRepeat = 'once' | 'daily' | 'weekdays';

export interface DepartureReminder {
  id: number;
  destination: string;
  time: string;
  repeat: ReminderRepeat;
  lead: number;
  departure_at: string;
  next_send_at: string;
}

export interface AuthResult {
  ok: boolean;
  challenge?: string;
  /** 'backend_required' while only the demo adapter exists. */
  code?: string;
  session?: Session;
  account?: AccountProfile;
  reminders?: DepartureReminder[];
  placeLabels?: PlaceLabel[];
  botPrompted?: boolean;
  resetToken?: string;
  telegram?: { url: string; app_url?: string; verifier: string; code: string; expires_in: number };
}

export interface SignInCredentials {
  method: 'email' | 'phone';
  identifier: string;
  secret: string;
}

export interface RegisterDetails {
  consent: string;
  fullName?: string;
  username?: string;
  email: string;
  phone: string;
  password?: string;
}

/** What a real backend adapter must implement. */
export interface AuthAdapter {
  signIn(credentials: SignInCredentials): Promise<AuthResult>;
  register(details: RegisterDetails): Promise<AuthResult>;
  requestRecovery(target: { method: 'email' | 'phone'; target: string }): Promise<AuthResult>;
  verifyCode(payload: { code: string; target?: string }): Promise<AuthResult>;
  resetPassword(payload: { secret: string; resetToken?: string }): Promise<AuthResult>;
  signInWithGoogle(): Promise<AuthResult>;
}
