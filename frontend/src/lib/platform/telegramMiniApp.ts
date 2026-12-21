declare global {
  interface Window {
    Telegram?: { WebApp?: { initData?: string } };
  }
}

// Capture Telegram's launch fragment before the map and login screens change the hash.
const launchData = typeof location === 'undefined'
  ? ''
  : new URLSearchParams(location.hash.slice(1)).get('tgWebAppData') ?? '';

/** This only detects a Mini App launch. The server authenticates the signed data. */
export function telegramMiniAppData(): string {
  return window.Telegram?.WebApp?.initData || launchData;
}
