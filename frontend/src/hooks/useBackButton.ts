import { useEffect, useRef } from 'react';

/**
 * Makes the browser and Android Back button close the top screen instead of leaving Chrok.
 *
 * `depth` is how many Back presses the UI needs to reach the home map. Each level gets one
 * history entry, added when the rider opens it, so browsers do not skip it.
 */
export function useBackButton(depth: number, loginOpen: boolean, onBack: () => void): void {
  /** Depth of the history entry the browser is on. */
  const at = useRef(0);
  const latest = useRef({ depth, loginOpen, onBack });
  latest.current = { depth, loginOpen, onBack };

  useEffect(() => {
    history.replaceState({ chrokDepth: 0 }, '');
    at.current = 0;
    const onPop = () => {
      const now: unknown = history.state?.chrokDepth;
      if (typeof now !== 'number') {
        /* The login page adds its own #hash entries. Step over any left behind once it is closed. */
        if (!latest.current.loginOpen) history.back();
        return;
      }
      if (now > at.current) {
        /* Forward, or a leftover entry: the screen it belonged to is gone. */
        history.go(at.current - now);
      } else if (now < at.current) {
        at.current = now;
        if (latest.current.depth > now) latest.current.onBack();
      }
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const from = at.current;
    at.current = depth;
    if (depth < from) history.go(depth - from);
    for (let level = from + 1; level <= depth; level++) history.pushState({ chrokDepth: level }, '');
  }, [depth]);
}
