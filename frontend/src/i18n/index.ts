import type { Lang, Named } from '../types';
import { en } from './en';
import type { Copy } from './en';
import { km } from './km';

export type { Copy };

const CATALOGS: Record<Lang, Copy> = { en, km };

export const copyFor = (lang: Lang): Copy => CATALOGS[lang === 'km' ? 'km' : 'en'];

/** Display name of a place, shelter, or flood spot in the active language. */
export const nameOf = (lang: Lang, record: Named): string => (lang === 'km' ? record.k : record.n);

export function formatDistance(lang: Lang, meters: number): string {
  const copy = copyFor(lang);
  return meters < 1000
    ? `${Math.max(10, Math.round(meters / 10) * 10)} ${copy.m}`
    : `${(meters / 1000).toFixed(1)} ${copy.km}`;
}

/** Clock time a number of minutes from now: "8:35 pm" in English, or "8:35" when short. */
export function clockText(lang: Lang, minutesFromNow: number, short = false): string {
  return timeText(lang, new Date(Date.now() + minutesFromNow * 60000), short);
}

/** A clock time as the designs write it: "5:35 pm", "5:35 ល្ងាច", or "5:35" when short. */
export function timeText(lang: Lang, date: Date, short = false): string {
  const hours = date.getHours();
  const time = `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
  const copy = copyFor(lang);
  return short ? time : `${time} ${hours < 12 ? copy.am : copy.pm}`;
}

const KM_MONTHS: Record<string, string> = {
  January: 'មករា', February: 'កុម្ភៈ', March: 'មីនា', April: 'មេសា', May: 'ឧសភា', June: 'មិថុនា',
  July: 'កក្កដា', August: 'សីហា', September: 'កញ្ញា', October: 'តុលា', November: 'វិច្ឆិកា', December: 'ធ្នូ',
};

/** The date words of a report ("June 2026", "date not given"). In Khmer the known words are translated and the rest stays. */
export function whenInLanguage(lang: Lang, when: string): string {
  if (lang !== 'km') return when;
  return when
    .replace('date not given', 'មិនបានប្រាប់ថ្ងៃ') // TODO: team check
    .replace('(date of the news)', '(ថ្ងៃចេញព័ត៌មាន)') // TODO: team check
    .replace(/[A-Z][a-z]+/g, (word) => KM_MONTHS[word] ?? word);
}

/** A clock time in Phnom Penh, whatever the phone's own time zone is. */
export function phnomPenhTime(lang: Lang, ms: number): string {
  const inPhnomPenh = new Date(ms + 7 * 3_600_000);
  const hours = inPhnomPenh.getUTCHours();
  const copy = copyFor(lang);
  return `${hours % 12 || 12}:${String(inPhnomPenh.getUTCMinutes()).padStart(2, '0')} ${hours < 12 ? copy.am : copy.pm}`;
}
