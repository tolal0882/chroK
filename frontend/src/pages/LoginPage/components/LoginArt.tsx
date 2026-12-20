import { useSyncExternalStore } from 'react';
import type { ThemeName } from '../../../lib/map/constants';

const BASE = import.meta.env.BASE_URL;

/** Must match the "mobile portrait" media query in mobileLogin.css. */
const MOBILE_QUERY = '(max-width: 767px) and (orientation: portrait)';
const mobileMedia = typeof matchMedia === 'function' ? matchMedia(MOBILE_QUERY) : null;

function subscribe(listener: () => void): () => void {
  mobileMedia?.addEventListener('change', listener);
  return () => mobileMedia?.removeEventListener('change', listener);
}

const isMobile = () => mobileMedia?.matches ?? false;

/**
 * Login background: keeps both day and night animated pairs mounted so switching
 * themes cross-fades smoothly without flashing or restarting the scene.
 */
export function LoginArt({ theme }: { theme: ThemeName }) {
  const mobile = useSyncExternalStore(subscribe, isMobile);
  const device = mobile ? 'mobile' : 'desktop';
  const dark = theme === 'dark';

  return (
    <div className="login-art" aria-hidden="true">
      <div className={`login-art-layer${dark ? '' : ' is-active'}`}>
        <img className="login-art-scene" src={`${BASE}login/${device}-day-scene.svg`} alt="" aria-hidden="true" draggable={false} />
        <img className="login-art-motion" src={`${BASE}login/${device}-day-motion.svg`} alt="" aria-hidden="true" draggable={false} />
      </div>
      <div className={`login-art-layer${dark ? ' is-active' : ''}`}>
        <img className="login-art-scene" src={`${BASE}login/${device}-night-scene.svg`} alt="" aria-hidden="true" draggable={false} />
        <img className="login-art-motion" src={`${BASE}login/${device}-night-motion.svg`} alt="" aria-hidden="true" draggable={false} />
      </div>
    </div>
  );
}
