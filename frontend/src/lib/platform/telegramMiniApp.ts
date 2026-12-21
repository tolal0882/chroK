declare global {
  interface Window {
    Telegram?: { WebApp?: { initData?: string } };
    TelegramWebviewProxy?: { postEvent: (name: string, data: string) => void };
    TelegramGameProxy?: { receiveEvent?: (name: string, data: unknown) => void };
  }
}

// Capture Telegram's launch fragment before the map and login screens change the hash.
const launchParams = new URLSearchParams(typeof location === 'undefined' ? '' : location.hash.slice(1));
const launchData = launchParams.get('tgWebAppData') ?? '';

export const telegramInsetsChanged = 'chrok:telegram-insets-changed';

export function setupTelegramSafeArea(): void {
  const bridge = window.TelegramWebviewProxy;
  if (!bridge || launchParams.get('tgWebAppPlatform') !== 'ios') return;

  const root = document.documentElement;
  root.dataset.telegramIos = '';
  if (launchParams.has('tgWebAppFullscreen')) {
    // Reserve room for the native row until Telegram reports its first measurement.
    root.style.setProperty('--telegram-content-top', '56px');
  }

  // Telegram iOS delivers view events through TelegramGameProxy.
  const receiver = window.TelegramGameProxy ??= {};
  const previous = receiver.receiveEvent;
  receiver.receiveEvent = (name, data) => {
    previous?.call(receiver, name, data);

    let property: string;
    if (name === 'safe_area_changed') property = '--telegram-device-top';
    else if (name === 'content_safe_area_changed') property = '--telegram-content-top';
    else return;

    if (!data || typeof data !== 'object' || !('top' in data)) return;
    const { top } = data;
    if (typeof top !== 'number' || !Number.isFinite(top) || top < 0) return;
    const value = `${top}px`;
    if (root.style.getPropertyValue(property) === value) return;
    root.style.setProperty(property, value);
    window.dispatchEvent(new Event(telegramInsetsChanged));
  };

  bridge.postEvent('web_app_request_safe_area', '""');
  bridge.postEvent('web_app_request_content_safe_area', '""');
}

/** This only detects a Mini App launch. The server authenticates the signed data. */
export function telegramMiniAppData(): string {
  return window.Telegram?.WebApp?.initData || launchData;
}
