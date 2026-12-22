type ReceiveEvent = (name: string, data: unknown) => void;
type SendEvent = (name: string, data?: Record<string, unknown>) => void;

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
const fullscreenResponseMs = 500;

export const telegramInsetsChanged = 'chrok:telegram-insets-changed';
let send: SendEvent | undefined;
let onMapReady: (() => void) | undefined;

/** This only detects a Mini App launch. The server authenticates the signed data. */
export function telegramMiniAppData(): string {
  return window.Telegram?.WebApp?.initData || launchData;
}

export function closeTelegramMiniApp(): void {
  send?.('web_app_close');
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
  let post: SendEvent;
  if (bridge) {
    post = (name, data) => bridge.postEvent(name, JSON.stringify(data ?? ''));
  } else if (external?.notify) {
    post = (eventType, eventData) => external.notify!(JSON.stringify({ eventType, eventData }));
  } else if (isTelegramWebFrame()) {
    post = (eventType, eventData) => parent.postMessage(JSON.stringify({ eventType, eventData }), webTelegramOrigin);
  } else {
    return;
  }
  send = post;

  const root = document.documentElement;
  root.dataset.telegramMiniApp = '';
  const fullscreenFlag = launchParams.get('tgWebAppFullscreen');
  let fullscreen = fullscreenFlag === '1' || fullscreenFlag === 'true';
  const version = Number.parseInt(launchParams.get('tgWebAppVersion') ?? '', 10);
  let supportsFullscreen = Number.isNaN(version) || version >= 8;
  let active = true;
  let ready = false;
  let expanded = false;
  let fullscreenTimer: number | undefined;

  const stopFullscreenTimer = () => {
    window.clearTimeout(fullscreenTimer);
    fullscreenTimer = undefined;
  };
  const expand = () => {
    if (expanded) return;
    expanded = true;
    post('web_app_expand');
  };
  const enterFullscreen = (reopened = false) => {
    if (!ready || !active || fullscreenTimer !== undefined) return;
    if (fullscreen) {
      if (reopened) post('web_app_request_fullscreen');
      return;
    }
    if (!supportsFullscreen) {
      expand();
      return;
    }
    // Some hosts ignore the first request while their window is opening.
    fullscreenTimer = window.setTimeout(() => {
      fullscreenTimer = undefined;
      expand();
      if (active && !fullscreen && supportsFullscreen) {
        fullscreenTimer = window.setTimeout(() => {
          fullscreenTimer = undefined;
          post('web_app_request_fullscreen');
        }, fullscreenResponseMs);
      }
    }, fullscreenResponseMs);
    post('web_app_request_fullscreen');
  };

  const receive: ReceiveEvent = (name, data) => {
    if (name === 'fullscreen_changed') {
      const state = (data as { is_fullscreen?: boolean } | null)?.is_fullscreen;
      if (typeof state === 'boolean') {
        fullscreen = state;
        if (state) stopFullscreenTimer();
      }
      return;
    }
    if (name === 'fullscreen_failed') {
      stopFullscreenTimer();
      if ((data as { error?: string } | null)?.error === 'ALREADY_FULLSCREEN') {
        fullscreen = true;
      } else {
        supportsFullscreen = false;
        if (ready && active) expand();
      }
      return;
    }
    if (name === 'visibility_changed') {
      const visible = (data as { is_visible?: boolean } | null)?.is_visible;
      if (typeof visible !== 'boolean' || visible === active) return;
      active = visible;
      if (active) {
        expanded = false;
        enterFullscreen(true);
      } else {
        stopFullscreenTimer();
      }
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
    post('iframe_ready', { reload_supported: false });
  }

  if (platform === 'ios' && fullscreen) {
    // Reserve the native row until Telegram sends its first inset measurement.
    root.style.setProperty('--telegram-content-top', '56px');
  }

  if (supportsFullscreen) {
    post('web_app_request_safe_area');
    post('web_app_request_content_safe_area');
  }
  onMapReady = () => {
    ready = true;
    post('web_app_ready');
    enterFullscreen();
  };
}

export function notifyTelegramMapReady(): void {
  const notify = onMapReady;
  onMapReady = undefined;
  notify?.();
}
