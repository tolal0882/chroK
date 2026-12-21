import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '../../../components/Icon';
import { effectiveTheme, useTheme } from '../../../hooks/useTheme';
import { authRequest, providers, version } from '../../../services/adapters/apiAuth';
import type { AccountProfile, AuthResult, Provider } from '../../../services/authTypes';
import type { Session } from '../../../services/session';
import { authCopyFor, type AuthCopy } from '../authCopy';
import type { Lang } from '../../../types';
import { AccountAgreement } from './AccountAgreement';
import { GoogleIcon, TelegramIcon } from './SocialAuthRow';

export type { Provider } from '../../../services/authTypes';
type Google = {
  initialize: (options: { client_id: string; callback: (r: {credential: string}) => void }) => void;
  renderButton: (element: HTMLElement, options: {
    theme: 'outline' | 'outline_dark';
    size: 'large';
    text: 'signin_with' | 'signup_with' | 'continue_with';
    locale: Lang;
    width: string;
  }) => void;
};
declare global {
  interface Window {
    google?: { accounts: { id: Google } };
    chrokTelegram?: (user: unknown) => void;
  }
}

interface ModalProps {
  title: string;
  closeLabel: string;
  close: () => void;
  children: ReactNode;
  mark?: ReactNode;
  description?: string;
  dismissible?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  glass?: boolean;
}

function Modal({ title, closeLabel, close, children, mark, description, dismissible = true, initialFocus, glass = false }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const { theme } = useTheme();
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    initialFocus?.current?.focus();
    return () => element.close();
  }, [initialFocus]);
  return (
    <dialog
      ref={dialog}
      className={glass ? 'account-dialog glass' : 'account-dialog'}
      data-theme={theme}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (dismissible) close();
      }}
    >
      <button type="button" className="account-dialog-close" aria-label={closeLabel} disabled={!dismissible} onClick={close}>
        <Icon name="close" />
      </button>
      <header className="account-dialog-header">
        {mark && <span className="account-dialog-icon" aria-hidden="true">{mark}</span>}
        <h2 id={titleId}>{title}</h2>
      </header>
      {description && <p id={descriptionId} className="account-dialog-description">{description}</p>}
      {children}
    </dialog>
  );
}

export { Modal as AccountModal };

const terms = [
  ['Use CHROK only if you can agree to these terms or have permission from a parent or guardian. Provide accurate information, protect your credentials and report unauthorized use.',
   'ប្រើ CHROK នៅពេលអ្នកអាចយល់ព្រមនឹងលក្ខខណ្ឌនេះ ឬមានការអនុញ្ញាតពីមាតាបិតា ឬអាណាព្យាបាល។ ផ្ដល់ព័ត៌មានត្រឹមត្រូវ ការពារគណនី និងរាយការណ៍ការប្រើប្រាស់ដោយគ្មានការអនុញ្ញាត។'],
  ['Flood depths, forecasts, traffic and routes are estimates. Conditions can change quickly. Follow official alerts and road closures. Never enter floodwater based on a route suggestion. Stop safely before using your phone.',
   'ជម្រៅទឹក ការព្យាករណ៍ ចរាចរណ៍ និងផ្លូវជាការប៉ាន់ស្មាន។ ស្ថានភាពអាចប្រែប្រួលលឿន។ អនុវត្តតាមការជូនដំណឹង និងការបិទផ្លូវផ្លូវការ។ កុំឆ្លងទឹកជំនន់ដោយផ្អែកលើផ្លូវដែលកម្មវិធីណែនាំ។ ឈប់នៅកន្លែងមានសុវត្ថិភាពមុនប្រើទូរសព្ទ។'],
  ['Do not misuse verification messages, interfere with the service or access other accounts. We may restrict abusive accounts. CHROK and its licensors retain their rights in software, maps and content. Respect attribution and licensing requirements.',
   'កុំប្រើសារផ្ទៀងផ្ទាត់ខុសគោលបំណង រំខានសេវា ឬចូលគណនីអ្នកដទៃ។ យើងអាចកម្រិតគណនីដែលបំពាន។ CHROK និងម្ចាស់អាជ្ញាបណ្ណរក្សាសិទ្ធិលើកម្មវិធី ផែនទី និងមាតិកា។ សូមគោរពលក្ខខណ្ឌអាជ្ញាបណ្ណ និងបញ្ជាក់ប្រភព។'],
  ['Service may be interrupted. You can stop using CHROK or request account deletion. We will publish updates here with a revision date. These terms preserve your rights under applicable law.',
   'សេវាអាចផ្អាក។ អ្នកអាចឈប់ប្រើ CHROK ឬស្នើលុបគណនី។ យើងនឹងផ្សាយការកែប្រែនៅទីនេះជាមួយកាលបរិច្ឆេទ។ អ្នកនៅតែមានសិទ្ធិតាមច្បាប់ជាធរមាន។'],
];
const privacy = [
  ['CHROK uses your name, username, email or phone, password hash and agreement record to manage your account. Google or Telegram may share a profile name, account ID and verified email. We use this information to authenticate you and link accounts you choose.',
   'CHROK ប្រើឈ្មោះ ឈ្មោះអ្នកប្រើ អ៊ីមែល ឬទូរសព្ទ តម្លៃហាសនៃពាក្យសម្ងាត់ និងកំណត់ត្រាយល់ព្រម ដើម្បីគ្រប់គ្រងគណនី។ Google ឬ Telegram អាចផ្ដល់ឈ្មោះ លេខសម្គាល់ និងអ៊ីមែលដែលបានផ្ទៀងផ្ទាត់ ដើម្បីបញ្ជាក់អត្តសញ្ញាណ និងភ្ជាប់គណនីតាមការជ្រើសរើសរបស់អ្នក។'],
  ['With location permission, CHROK uses GPS for nearby places and routing. You can revoke permission in your device settings. Map searches, route coordinates and usage events may be sent to servers and map providers. Device storage may retain preferences, saved places and recent searches. Clearing site data removes local records.',
   'ដោយមានការអនុញ្ញាត CHROK ប្រើ GPS សម្រាប់ទីកន្លែងក្បែរ និងផ្លូវ។ អ្នកអាចដកការអនុញ្ញាតក្នុងការកំណត់ឧបករណ៍។ ការស្វែងរក កូអរដោនេផ្លូវ និងសកម្មភាពអាចផ្ញើទៅម៉ាស៊ីនមេ និងអ្នកផ្ដល់ផែនទី។ ឧបករណ៍អាចរក្សាចំណូលចិត្ត ទីកន្លែង និងការស្វែងរកថ្មីៗ។ ការសម្អាតទិន្នន័យគេហទំព័រលុបកំណត់ត្រាក្នុងឧបករណ៍។'],
  ['Vercel and Railway host the service. Brevo processes delivery addresses and verification messages. Providers may process data outside Cambodia. We use session cookies or temporary session tokens, hashed passwords and rate limits to protect access. Codes expire in 60 seconds. Pending details expire 15 minutes after the last code. Account records remain until deletion. Operational logs and backups may persist after deletion.',
   'Vercel និង Railway ផ្ទុកសេវា។ Brevo ដំណើរការអាសយដ្ឋាន និងសារផ្ទៀងផ្ទាត់។ ទិន្នន័យអាចដំណើរការក្រៅកម្ពុជា។ យើងប្រើខូគី ឬថូខិនបណ្ដោះអាសន្ន ការហាសពាក្យសម្ងាត់ និងកម្រិតសំណើ។ លេខកូដផុតកំណត់ក្នុង ៦០ វិនាទី។ ទិន្នន័យរង់ចាំផុតកំណត់ ១៥ នាទីក្រោយលេខកូដចុងក្រោយ។ ទិន្នន័យគណនីរក្សារហូតដល់លុប។ កំណត់ត្រាប្រតិបត្តិការ និងច្បាប់ចម្លងអាចនៅសល់ក្រោយលុប។'],
  ['You can request access, correction or deletion and withdraw consent. We may verify your identity and retain records required by law.',
   'អ្នកអាចស្នើមើល កែតម្រូវ លុបទិន្នន័យ និងដកការយល់ព្រម។ យើងអាចផ្ទៀងផ្ទាត់អត្តសញ្ញាណ និងរក្សាកំណត់ត្រាដែលច្បាប់តម្រូវ។'],
];

export function Legal({ title, t, close, lang }: { title: string; t: AuthCopy; close: () => void; lang?: Lang }) {
  const [contact, setContact] = useState('');
  useEffect(() => { void providers().then(p => setContact(p.contact)).catch(() => {}); }, []);
  const paragraphs = title === t.termsName ? terms : privacy;
  return <Modal title={title} closeLabel={t.closeDialog} close={close}>
    <small>CHROK · {version}</small>
    {paragraphs.map(pair => <p key={pair[0]}>{pair[(lang ?? document.documentElement.lang) === 'km' ? 1 : 0]}</p>)}
    {contact && <a href={'mailto:' + contact}>{contact}</a>}
  </Modal>;
}

export function PublishedLegal({ kind, lang, close }: { kind: 'terms' | 'privacy'; lang: Lang; close: () => void }) {
  const t = authCopyFor(lang);
  return <Legal title={kind === 'terms' ? t.termsName : t.privacyName} t={t} lang={lang} close={close} />;
}

export function TelegramMiniAppDialog({ data, lang, mode, close, onAuthenticated }: {
  data: string;
  lang: Lang;
  mode: 'login' | 'register';
  close: () => void;
  onAuthenticated: (session: Session) => void;
}) {
  const t = authCopyFor(lang);
  const approvalId = useId();
  const initialRequest = useRef<Promise<AuthResult> | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [legal, setLegal] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const needsTerms = code === 'consent_required';
  const finish = useCallback((result: AuthResult) => {
    if (result.session) onAuthenticated(result.session);
    else setCode(result.code ?? 'network_error');
  }, [onAuthenticated]);

  useEffect(() => {
    let active = true;
    initialRequest.current ??= authRequest('telegram/mini-app', { init_data: data, intent: mode });
    void initialRequest.current.then((result) => { if (active) finish(result); });
    return () => { active = false; };
  }, [data, mode, finish]);

  const submit = async (intent: 'login' | 'register') => {
    setSubmitting(true);
    const result = await authRequest('telegram/mini-app', {
      init_data: data, intent, ...(intent === 'register' ? { consent: version } : {}),
    });
    setSubmitting(false);
    finish(result);
  };

  let error: string | null = null;
  if (code === 'already_exists') error = t.socialAccountExists;
  else if (code === 'link_required') error = t.miniAppLinkRequired;
  else if (code === 'invalid_identity' || code === 'used_identity' || code === 'telegram_init_expired') error = t.miniAppReopen;
  else if (code && !needsTerms) error = t.miniAppUnavailable;

  return (
    <Modal
      title={t.providerTitle(needsTerms ? 'register' : mode, t.telegram)}
      description={needsTerms ? t.providerDescription.register : undefined}
      mark={<TelegramIcon />}
      closeLabel={t.closeDialog}
      close={close}
      dismissible={!submitting}
    >
      {!code && <p className="account-provider-status" role="status">{t.telegramConnectingTitle}…</p>}
      {needsTerms && (
        <>
          <AccountAgreement id={approvalId} checked={accepted} disabled={submitting} onChange={setAccepted} onLegal={setLegal} t={t} />
          <button type="button" className="account-dialog-action" disabled={!accepted || submitting} onClick={() => void submit('register')}>
            {submitting ? t.providerFinishing : t.createAccountBtn}
          </button>
        </>
      )}
      {error && <p className="account-provider-feedback" role="alert">{error}</p>}
      {error && (
        <button type="button" className="account-dialog-action" disabled={submitting}
          onClick={code === 'already_exists' ? () => void submit('login') : close}>
          {submitting ? t.providerFinishing : code === 'already_exists' ? t.signInLink : t.miniAppOtherSignIn}
        </button>
      )}
      {legal && <Legal title={legal} t={t} close={() => setLegal('')} />}
    </Modal>
  );
}

export function TelegramBotDialog({ lang, mode, close, onRegister, onSignIn, onAuthenticated }: {
  lang: Lang;
  mode: 'login' | 'register';
  close: () => void;
  onRegister: () => void;
  onSignIn: () => void;
  onAuthenticated: (session: Session) => void;
}) {
  const t = authCopyFor(lang);
  const [attempt, setAttempt] = useState<AuthResult['telegram']>();
  const [fallback, setFallback] = useState(false);
  const [expired, setExpired] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    let checking = false;
    let timer: number | undefined;
    let checkOnReturn: (() => void) | undefined;
    async function start() {
      const result = await authRequest('telegram/start', { lang });
      if (!active) return;
      if (!result.ok || !result.telegram) {
        setFallback(true);
        return;
      }
      const telegram = result.telegram;
      const deadline = Date.now() + telegram.expires_in * 1000;
      setAttempt(telegram);
      async function check() {
        if (!active || checking) return;
        window.clearTimeout(timer);
        if (Date.now() >= deadline) {
          setExpired(true);
          return;
        }
        checking = true;
        const finished = await authRequest('telegram/finish', { verifier: telegram.verifier });
        if (!active) return;
        if (finished.session) {
          onAuthenticated(finished.session);
        } else if (finished.code === 'telegram_expired') {
          const existing = await authRequest('session');
          if (!active) return;
          if (existing.ok) onAuthenticated({ mode: 'user', startedAt: new Date().toISOString() });
          else setExpired(true);
        } else {
          checking = false;
          timer = window.setTimeout(check, 3500);
        }
      }
      checkOnReturn = () => {
        if (document.visibilityState === 'visible') void check();
      };
      window.addEventListener('focus', checkOnReturn);
      document.addEventListener('visibilitychange', checkOnReturn);
      timer = window.setTimeout(check, 3500);
    }
    void start();
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (checkOnReturn) {
        window.removeEventListener('focus', checkOnReturn);
        document.removeEventListener('visibilitychange', checkOnReturn);
      }
    };
  }, [lang, retry, onAuthenticated]);

  if (fallback) return (
    <ProviderDialog provider="telegram" mode={mode} lang={lang} close={close}
      onRegister={onRegister} onSignIn={onSignIn} onAuthenticated={onAuthenticated} />
  );

  // Older servers still return the equivalent t.me link during a rolling deploy.
  const webLink = attempt ? new URL(attempt.url) : null;
  const appLink = attempt?.app_url ?? (webLink
    ? `tg://resolve?domain=${encodeURIComponent(webLink.pathname.slice(1))}&start=${encodeURIComponent(webLink.searchParams.get('start') ?? '')}`
    : undefined);

  return <Modal
    title={t.telegramReadyTitle}
    description={t.telegramBotDescription}
    mark={<TelegramIcon />}
    closeLabel={t.closeDialog}
    close={close}
  >
    {expired ? (
      <>
        <p className="account-provider-feedback" role="status">{t.telegramBotExpired}</p>
        <button type="button" className="account-dialog-action" onClick={() => {
          setAttempt(undefined);
          setExpired(false);
          setRetry((current) => current + 1);
        }}>{t.telegramBotRetry}</button>
      </>
    ) : attempt ? (
      <>
        <div className="account-telegram-code">
          <span>{t.telegramBotCode}</span>
          <strong>{attempt.code}</strong>
        </div>
        <a className="account-dialog-action" href={appLink}>
          {t.openTelegram}
        </a>
        <p className="account-provider-status account-telegram-wait" role="status">{t.telegramBotWaiting}</p>
      </>
    ) : <p className="account-provider-status" role="status">{t.telegramConnectingTitle}…</p>}
  </Modal>;
}

export function ProviderDialog({ provider, mode, lang, close, onRegister, onSignIn, onAuthenticated, onLinked }: {
  provider: Provider;
  mode: 'login' | 'register' | 'link';
  lang: Lang;
  close: () => void;
  onRegister?: () => void;
  onSignIn?: () => void;
  onAuthenticated?: (session: Session) => void;
  onLinked?: (account?: AccountProfile) => void;
}) {
  const t = authCopyFor(lang);
  const km = lang === 'km';
  const mount = useRef<HTMLDivElement>(null);
  const agreementId = useId();
  const [accepted, setAccepted] = useState(false);
  const [legal, setLegal] = useState('');
  const [error, setError] = useState<'unavailable' | 'register' | 'existing' | 'link' | 'reauth' | 'failed' | null>(null);
  const [linked, setLinked] = useState(false);
  const ready = mode !== 'register' || accepted;
  const [loading, setLoading] = useState(ready);
  const [submitting, setSubmitting] = useState(false);
  const busy = loading || submitting;
  const errors = {
    unavailable: km ? 'សេវានេះមិនទាន់អាចប្រើបានទេ។' : 'This provider is currently unavailable.',
    register: t.socialAccountMissing,
    existing: t.socialAccountExists,
    link: t.socialLinkRequired,
    reauth: t.linkRecentSignIn,
    failed: km ? 'សូមចូលគណនីដើម រួចភ្ជាប់ម្ដងទៀត។' : 'Could not connect. Sign in to your original account and link from the menu.',
  };
  useEffect(() => {
    if (!ready || linked) return;
    let disposed = false;
    let sending = false;
    const node = mount.current!;
    setLoading(true);
    const widgetLoaded = () => { if (!disposed) setLoading(false); };
    const unavailable = () => {
      if (disposed) return;
      setLoading(false);
      setError('unavailable');
    };
    const finish = async (credential: unknown) => {
      if (disposed || sending) return;
      sending = true;
      setError(null);
      setSubmitting(true);
      const result = await authRequest('social', {
        provider,
        credential,
        ...(mode === 'register' ? { consent: version } : {}),
        link: mode === 'link',
      });
      if (disposed) return;
      sending = false;
      setSubmitting(false);
      if (!result.ok) {
        if (mode === 'link' && result.code === 'reauth_required') setError('reauth');
        else if (mode === 'register' && result.code === 'already_exists') setError('existing');
        else if (mode === 'login' && result.code === 'link_required') setError('link');
        else if (mode === 'login' && result.code === 'consent_required') setError('register');
        else setError('failed');
      } else if (mode === 'link') {
        setLinked(true);
        onLinked?.(result.account);
      }
      else if (result.session) onAuthenticated?.(result.session);
    };
    const script = document.createElement('script');
    script.onerror = unavailable;
    void providers().then(config => {
      if (disposed) return;
      if (!config[provider]) return unavailable();
      if (provider === 'google') {
        script.src = `https://accounts.google.com/gsi/client?hl=${lang}`;
        script.onload = () => {
          if (disposed) return;
          const google = window.google?.accounts.id;
          if (!google) return unavailable();
          google.initialize({ client_id: config.google, callback: r => void finish(r.credential) });
          google.renderButton(node, {
            theme: effectiveTheme() === 'dark' ? 'outline_dark' : 'outline',
            size: 'large',
            text: mode === 'register' ? 'signup_with' : mode === 'login' ? 'signin_with' : 'continue_with',
            locale: lang,
            width: String(Math.floor(node.clientWidth)),
          });
          widgetLoaded();
        };
      } else {
        window.chrokTelegram = finish;
        script.src = 'https://telegram.org/js/telegram-widget.js?22';
        script.dataset.telegramLogin = config.telegram.replace(/^@/, '');
        script.dataset.onauth = 'chrokTelegram(user)';
        script.dataset.size = 'large';
        script.onload = widgetLoaded;
      }
      node.append(script);
    }).catch(unavailable);
    return () => {
      disposed = true;
      node.replaceChildren();
      delete window.chrokTelegram;
    };
  }, [provider, mode, ready, linked, lang, onAuthenticated, onLinked]);

  return <Modal
    title={t.providerTitle(mode, t[provider])}
    description={t.providerDescription[mode]}
    mark={provider === 'google' ? <GoogleIcon /> : <TelegramIcon />}
    closeLabel={t.closeDialog}
    close={close}
  >
    {mode === 'register' && error !== 'existing' && (
      <AccountAgreement
        id={agreementId}
        checked={accepted}
        disabled={submitting}
        onChange={(checked) => {
          setError(null);
          setLoading(checked);
          setAccepted(checked);
        }}
        onLegal={setLegal}
        t={t}
      />
    )}
    <div
      className="account-provider-slot"
      hidden={!ready || linked || (error !== null && error !== 'failed')}
      data-busy={busy}
    >
      <div className="account-provider-widget" data-provider={provider} ref={mount} aria-busy={busy} />
      {busy && (
        <p className="account-provider-status" role="status">
          {submitting ? t.providerFinishing : provider === 'google' ? t.googleConnectingTitle : t.telegramConnectingTitle}…
        </p>
      )}
    </div>
    {error && <p className="account-provider-feedback" role="alert">{errors[error]}</p>}
    {error === 'register' && onRegister && (
      <button className="account-dialog-action" type="button" onClick={onRegister}>{t.createAccountLink}</button>
    )}
    {error === 'existing' && onSignIn && (
      <button className="account-dialog-action" type="button" onClick={onSignIn}>{t.signInLink}</button>
    )}
    {linked && <p className="account-provider-feedback" role="status">{km ? 'បានភ្ជាប់គណនី។' : 'Account connected.'}</p>}
    {legal && <Legal title={legal} t={t} close={() => setLegal('')} />}
  </Modal>;
}
