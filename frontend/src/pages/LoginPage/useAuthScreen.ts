import { useEffect, useLayoutEffect, useState } from 'react';

export const SCREENS = ['login', 'register', 'forgot', 'verify-email', 'verify-phone', 'reset'] as const;
export type ScreenName = (typeof SCREENS)[number];

const TITLES: Record<ScreenName, string> = {
  login: 'Sign In',
  register: 'Create Account',
  forgot: 'Recover Account',
  'verify-email': 'Verify Email',
  'verify-phone': 'Verify Phone',
  reset: 'Reset Password',
};

const fromHash = (): ScreenName | null => {
  const name = location.hash.slice(1);
  return (SCREENS as readonly string[]).includes(name) ? (name as ScreenName) : null;
};

/** Hash router: one screen at a time, with focus moved to its heading. */
export function useAuthScreen(): ScreenName {
  const [screen, setScreen] = useState<ScreenName>(() => fromHash() ?? 'login');

  useEffect(() => {
    let current = fromHash() ?? 'login';
    if (!fromHash()) history.replaceState(history.state, '', '#login');

    const route = () => {
      const next = fromHash() ?? 'login';
      if (next === current) return;
      current = next;
      setScreen(next);
    };
    addEventListener('hashchange', route);
    return () => removeEventListener('hashchange', route);
  }, []);

  useLayoutEffect(() => {
    document.title = `${TITLES[screen]} · Chrok`;
    const heading = document.querySelector<HTMLElement>(`[data-screen="${screen}"] :is(h1, h2)`);
    heading?.focus({ preventScroll: true });
  }, [screen]);

  return screen;
}
