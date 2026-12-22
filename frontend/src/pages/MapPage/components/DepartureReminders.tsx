import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SAVED_KINDS, type SavedPlaces } from '../../../lib/savedPlaces';
import { authRequest } from '../../../services/adapters/apiAuth';
import { searchLivePlaces, type RemotePlace } from '../../../services/apiClient';
import type { AuthResult, DepartureReminder, ReminderRepeat } from '../../../services/authTypes';
import { useLocale } from '../ViewContext';

export function DepartureReminders({ places, presetDestination, onScheduled }: {
  places: SavedPlaces;
  presetDestination?: string;
  onScheduled?: () => void;
}) {
  const { copy, lang } = useLocale();
  const [schedule, setSchedule] = useState<DepartureReminder[] | null>(null);
  const [destination, setDestination] = useState(presetDestination?.slice(0, 120) ?? '');
  const [searching, setSearching] = useState(false);
  const [options, setOptions] = useState<RemotePlace[]>([]);
  const [time, setTime] = useState('');
  const [date, setDate] = useState('');
  const [repeat, setRepeat] = useState<ReminderRepeat>('once');
  const [lead, setLead] = useState('30');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const revision = useRef(0);
  const changing = useRef(false);

  useEffect(() => {
    if (presetDestination) return;
    let active = true;
    const refresh = async () => {
      if (changing.current) return;
      const version = ++revision.current;
      const result = await authRequest('telegram/reminders');
      if (!active || version !== revision.current) return;
      if (result.reminders) setSchedule(result.reminders);
      else setNotice(copy.reminderLoadError);
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, [copy.reminderLoadError, presetDestination]);

  useEffect(() => {
    if (!searching || destination.trim().length < 2) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const results = await searchLivePlaces(destination, 5);
      if (active) setOptions(results ?? []);
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [destination, searching]);

  const choose = (name: string) => {
    setDestination(name);
    setSearching(false);
    setOptions([]);
  };
  const errorMessage = (result: AuthResult) => {
    if (result.code === 'reminder_past') return copy.reminderPast;
    if (result.code === 'reminder_duplicate') return copy.reminderDuplicate;
    if (result.code === 'reminder_limit') return copy.reminderLimit;
    return copy.reminderSaveError;
  };
  const change = async (path: string, body: unknown, success: string) => {
    if (changing.current) return false;
    changing.current = true;
    ++revision.current;
    setBusy(true);
    setNotice('');
    const result = await authRequest(path, body);
    if (result.reminders) setSchedule(result.reminders);
    setNotice(result.ok ? success : errorMessage(result));
    changing.current = false;
    setBusy(false);
    return result.ok;
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!destination.trim() || !time) return;
    if (await change('telegram/reminders', {
      destination: destination.trim(), time, repeat, lead: Number(lead), lang,
      date: repeat === 'once' && date ? date : undefined,
    }, copy.reminderSaved)) {
      choose('');
      setTime('');
      setDate('');
      onScheduled?.();
    }
  };
  const repeats = { once: copy.reminderOnce, daily: copy.reminderDaily, weekdays: copy.reminderWeekdays };
  const labels = { home: copy.placeHome, work: copy.placeWork, school: copy.placeSchool };
  const formatDeparture = new Intl.DateTimeFormat(lang === 'km' ? 'km-KH' : 'en-GB', {
    timeZone: 'Asia/Phnom_Penh', dateStyle: 'medium', timeStyle: 'short', hour12: false,
  });

  return (
    <div className="reminder-settings">
      <form className="reminder-form" onSubmit={(event) => void submit(event)}>
        {!presetDestination && (
          <>
            <label>
              {copy.reminderDestination}
              <input value={destination} maxLength={120} required onChange={(event) => {
                setOptions([]);
                setSearching(true);
                setDestination(event.target.value);
              }} placeholder={copy.reminderSearch} />
            </label>
            <div className="reminder-choices">
              {SAVED_KINDS.map((kind) => {
                const place = places[kind];
                return place && <button key={kind} type="button" onClick={() => choose(lang === 'km' && place.k ? place.k : place.n)}>{labels[kind]}</button>;
              })}
            </div>
            {options.length > 0 && (
              <ul className="reminder-results">
                {options.map((place) => {
                  const name = lang === 'km' && place.name_km ? place.name_km : place.name;
                  return <li key={place.id}><button type="button" onClick={() => choose(name)}>{name}{place.address && <small>{place.address}</small>}</button></li>;
                })}
              </ul>
            )}
          </>
        )}
        <label>{copy.reminderTime}<input type="time" value={time} required onChange={(event) => setTime(event.target.value)} /></label>
        <label>{copy.reminderRepeat}
          <select value={repeat} onChange={(event) => setRepeat(event.target.value as ReminderRepeat)}>
            {Object.entries(repeats).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        {repeat === 'once' && <label>{copy.reminderDate}<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>}
        <label>{copy.reminderLead}
          <select value={lead} onChange={(event) => setLead(event.target.value)}>
            <option value="0">{copy.reminderAtDeparture}</option>
            {[15, 30, 60].map((minutes) => <option key={minutes} value={minutes}>{copy.reminderMinutes(minutes)}</option>)}
          </select>
        </label>
        <button className="set-act" type="submit" disabled={busy}>{copy.reminderAdd}</button>
      </form>
      <p className="reminder-status" role="status">{notice}</p>
      {!presetDestination && schedule?.length === 0 && <p className="reminder-status">{copy.reminderNone}</p>}
      {!presetDestination && Boolean(schedule?.length) && (
        <ul className="reminder-list" aria-label={copy.setReminder}>
          {schedule?.map((item) => (
            <li key={item.id} className="set-row">
              <div className="set-txt">
                <b>{item.destination}</b>
                <small>{formatDeparture.format(new Date(item.departure_at))} · {repeats[item.repeat]}</small>
              </div>
              <button type="button" className="set-act danger" disabled={busy}
                aria-label={copy.reminderCancelName(item.destination)}
                onClick={() => void change('telegram/reminders/' + item.id + '/cancel', {}, copy.reminderCancelled)}>
                {copy.cancelAction}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!presetDestination && <small className="reminder-bot-help">{copy.reminderBotHelp}</small>}
    </div>
  );
}
