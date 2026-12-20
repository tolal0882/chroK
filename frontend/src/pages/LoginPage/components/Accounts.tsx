import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { authRequest, providers, version } from '../../../services/adapters/apiAuth';
import { authService } from '../../../services/authService';
import { authCopyFor, type AuthCopy } from '../authCopy';
import type { Lang } from '../../../types';

export type Provider = 'google' | 'telegram';
type Google = {
  initialize: (options: { client_id: string; callback: (r: {credential: string}) => void }) => void;
  renderButton: (element: HTMLElement, options: { theme: string; size: string }) => void;
};
declare global {
  interface Window {
    google?: { accounts: { id: Google } };
    chrokTelegram?: (user: unknown) => void;
  }
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return createPortal(
    <dialog ref={dialog} aria-label={title} onCancel={close}
      style={{ width: 'min(410px, 80vw)', maxHeight: '78dvh', padding: 24, border: 0, borderRadius: 20,
        background: 'Canvas', color: 'CanvasText', font: '16px/1.6 system-ui', colorScheme: 'light dark' }}>
      <button type="button" aria-label="Close" onClick={close}
        style={{ float: 'right', fontSize: 22, cursor: 'pointer', background: 'transparent', border: 0 }}>×</button>
      <h2 style={{ marginTop: 0, fontSize: 21 }}>{title}</h2>
      {children}
    </dialog>, document.body);
}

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

export function Legal({ title, t, close }: { title: string; t: AuthCopy; close: () => void }) {
  const [contact, setContact] = useState('');
  useEffect(() => { void providers().then(p => setContact(p.contact)).catch(() => {}); }, []);
  const paragraphs = title === t.termsName ? terms : privacy;
  return <Modal title={title} close={close}>
    <small>CHROK · {version}</small>
    {paragraphs.map(pair => <p key={pair[0]}>{pair[document.documentElement.lang === 'km' ? 1 : 0]}</p>)}
    {contact && <a href={'mailto:' + contact}>{contact}</a>}
  </Modal>;
}

export function ProviderDialog({ provider, mode, lang, close, onRegister }: {
  provider: Provider;
  mode: 'login' | 'register' | 'link';
  lang: Lang;
  close: () => void;
  onRegister?: () => void;
}) {
  const t = authCopyFor(lang);
  const km = lang === 'km';
  const mount = useRef<HTMLDivElement>(null);
  const [accepted, setAccepted] = useState(false);
  const [legal, setLegal] = useState('');
  const [error, setError] = useState<'unavailable' | 'register' | 'failed' | null>(null);
  const [linked, setLinked] = useState(false);
  const ready = mode !== 'register' || accepted;
  const errors = {
    unavailable: km ? 'សេវានេះមិនទាន់អាចប្រើបានទេ។' : 'This provider is currently unavailable.',
    register: t.socialAccountMissing,
    failed: km ? 'សូមចូលគណនីដើម រួចភ្ជាប់ម្ដងទៀត។' : 'Could not connect. Sign in to your original account and link from the menu.',
  };
  useEffect(() => {
    if (!ready || linked) return;
    let disposed = false;
    const node = mount.current!;
    const unavailable = () => { if (!disposed) setError('unavailable'); };
    const finish = async (credential: unknown) => {
      if (disposed) return;
      setError(null);
      const result = await authRequest('social', {
        provider,
        credential,
        ...(mode === 'register' ? { consent: version } : {}),
        link: mode === 'link',
      });
      if (disposed) return;
      if (!result.ok) {
        setError(mode === 'login' && result.code === 'consent_required' ? 'register' : 'failed');
      } else if (mode === 'link') setLinked(true);
      else if (result.session) authService.startSession(result.session);
    };
    const script = document.createElement('script');
    script.onerror = unavailable;
    void providers().then(config => {
      if (disposed) return;
      if (!config[provider]) return unavailable();
      if (provider === 'google') {
        script.src = 'https://accounts.google.com/gsi/client';
        script.onload = () => {
          if (disposed) return;
          const google = window.google?.accounts.id;
          if (!google) return unavailable();
          google.initialize({ client_id: config.google, callback: r => void finish(r.credential) });
          google.renderButton(node, { theme: 'outline', size: 'large' });
        };
      } else {
        window.chrokTelegram = finish;
        script.src = 'https://telegram.org/js/telegram-widget.js?22';
        script.dataset.telegramLogin = config.telegram.replace(/^@/, '');
        script.dataset.onauth = 'chrokTelegram(user)';
        script.dataset.size = 'large';
      }
      node.append(script);
    }).catch(unavailable);
    return () => {
      disposed = true;
      node.replaceChildren();
      delete window.chrokTelegram;
    };
  }, [provider, mode, ready, linked]);

  return <Modal title={t[provider]} close={close}>
    {mode === 'register' && <p>
      <input aria-label={t.errTerms} type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
      {t.agreePrefix} <button type="button" onClick={() => setLegal(t.termsName)}>{t.termsName}</button>
      {' '}{t.agreeAnd} <button type="button" onClick={() => setLegal(t.privacyName)}>{t.privacyName}</button>
    </p>}
    {legal && <Legal title={legal} t={t} close={() => setLegal('')} />}
    <div ref={mount} />
    {error && <p role="alert">{errors[error]}</p>}
    {error === 'register' && onRegister && <button type="button" onClick={onRegister}>{t.createAccountLink}</button>}
    {linked && <p role="status">{km ? 'បានភ្ជាប់គណនី។' : 'Account connected.'}</p>}
  </Modal>;
}
