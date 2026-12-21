type ReceiveEvent = (name: string, data: unknown) => void;
type SendEvent = (name: string) => void;

declare global {
  interface Window {
    Telegram?: { WebApp?: { initData?: string }; WebView?: { receiveEvent?: ReceiveEvent } };
    TelegramWebviewProxy?: { postEvent: (name: string, data: string) => void };
    TelegramGameProxy?: { receiveEvent?: ReceiveEvent };
    TelegramGameProxy_receiveEvent?: ReceiveEvent;
  }
}

// Capture Telegram's launch fragment before the map and login screens change the hash.
const launchParams = new URLSearchParams(typeof location === 'undefined' ? '' : location.hash.slice(1));
const launchData = launchParams.get('tgWebAppData') ?? '';
const webTelegramOrigin = 'https://web.telegram.org';
const edges = ['top', 'right', 'bottom', 'left'] as const;

export const telegramInsetsChanged = 'chrok:telegram-insets-changed';
let send: SendEvent | undefined;
let readySent = false;

/** This only detects a Mini App launch. The server authenticates the signed data. */
export function telegramMiniAppData(): string {
  return window.Telegram?.WebApp?.initData || launchData;
}

export function isTelegramMiniApp(): boolean {
  return Boolean(send || telegramMiniAppData());
}

export function isTelegramWebFrame(): boolean {
  return Boolean(launchData && window.parent !== window &&
    (launchParams.get('tgWebAppPlatform')?.startsWith('web') ||
      document.referrer.startsWith(webTelegramOrigin + '/')));
}

export function setupTelegramMiniApp(): void {
  const platform = launchParams.get('tgWebAppPlatform');
  if (!platform) return;

  const bridge = window.TelegramWebviewProxy;
  const external = window.external as (External & { notify?: (message: string) => void }) | undefined;
  const parent = window.parent;
  if (bridge) {
    send = (name) => bridge.postEvent(name, '""');
  } else if (external?.notify) {
    send = (eventType) => external.notify!(JSON.stringify({ eventType }));
  } else if (isTelegramWebFrame()) {
    send = (eventType) => parent.postMessage(JSON.stringify({ eventType }), webTelegramOrigin);
  } else {
    return;
  }

  const root = document.documentElement;
  root.dataset.telegramMiniApp = '';
  const receive: ReceiveEvent = (name, data) => {
    if (name === 'fullscreen_failed') {
      if ((data as { error?: string } | null)?.error !== 'ALREADY_FULLSCREEN') send?.('web_app_expand');
      return;
    }

    const kind = name === 'safe_area_changed' ? 'device' : name === 'content_safe_area_changed' ? 'content' : null;
    if (!kind || !data || typeof data !== 'object') return;
    const insets = data as Partial<Record<(typeof edges)[number], unknown>>;
    let changed = false;
    for (const edge of edges) {
      const inset = insets[edge];
      if (typeof inset !== 'number' || !Number.isFinite(inset) || inset < 0) continue;
      const property = `--telegram-${kind}-${edge}`;
      const value = `${inset}px`;
      if (root.style.getPropertyValue(property) === value) continue;
      root.style.setProperty(property, value);
      changed = true;
    }
    if (changed) window.dispatchEvent(new Event(telegramInsetsChanged));
  };

  if (bridge || external?.notify) {
    // Telegram uses the GameProxy callback on iOS and WebView on other native clients.
    const game = window.TelegramGameProxy ??= {};
    const telegram = window.Telegram ??= {};
    const webView = telegram.WebView ??= {};
    const previousGame = game.receiveEvent;
    const previousWebView = webView.receiveEvent;
    const previousLegacy = window.TelegramGameProxy_receiveEvent;
    game.receiveEvent = (name, data) => {
      previousGame?.call(game, name, data);
      receive(name, data);
    };
    webView.receiveEvent = (name, data) => {
      previousWebView?.call(webView, name, data);
      receive(name, data);
    };
    window.TelegramGameProxy_receiveEvent = (name, data) => {
      previousLegacy?.(name, data);
      receive(name, data);
    };
  } else {
    window.addEventListener('message', (event) => {
      if (event.source !== parent || event.origin !== webTelegramOrigin || typeof event.data !== 'string') return;
      let message: { eventType?: string; eventData?: unknown } | null;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (typeof message?.eventType === 'string') receive(message.eventType, message.eventData);
    });
    send('iframe_ready');
  }

  const fullscreen = launchParams.has('tgWebAppFullscreen');
  if (platform === 'ios' && fullscreen) {
    // Reserve the native row until Telegram sends its first inset measurement.
    root.style.setProperty('--telegram-content-top', '56px');
  }

  if (Number.parseInt(launchParams.get('tgWebAppVersion') ?? '', 10) >= 8) {
    if (!fullscreen) send('web_app_request_fullscreen');
    send('web_app_request_safe_area');
    send('web_app_request_content_safe_area');
  } else {
    send('web_app_expand');
  }
}

export function notifyTelegramMapReady(): void {
  if (!send || readySent) return;
  readySent = true;
  send('web_app_ready');
}
