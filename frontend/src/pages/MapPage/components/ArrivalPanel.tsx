import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { DemoSpot } from '../../../lib/demoReports';
import type { FloodReport, ReportResult } from '../../../services/apiClient';
import { useLocale } from '../ViewContext';

type Kind = FloodReport['kind'];
type Depth = NonNullable<FloodReport['depth']>;

const KINDS: Kind[] = ['water', 'blocked', 'receded', 'dry'];
const DEPTHS: Depth[] = ['ankle', 'hub', 'exhaust', 'knee'];
const picture = (name: string) => `${import.meta.env.BASE_URL}tutorial/${name}.svg`;

interface ArrivalPanelProps {
  /** Set after a ride: the summary comes first. Without it the report opens at once. */
  trip?: { place: string; minutes: number; km: number };
  /** Set in Demo mode: nothing is sent. `spot` is the simulated marker, if there is one. */
  demo?: { spot: DemoSpot | null };
  /** Out of the way while the rider moves the pin. The answers stay. */
  hidden: boolean;
  /** Waiting for GPS. */
  locating: boolean;
  /** "saved" only when the server really saved the report. */
  onReport: (report: FloodReport) => Promise<ReportResult | 'noPlace' | 'cancelled'>;
  onDone: () => void;
}

/** A report of the road here. After a ride the trip summary comes first. */
export function ArrivalPanel({ trip, demo, hidden, locating, onReport, onDone }: ArrivalPanelProps) {
  const { copy } = useLocale();
  const [screen, setScreen] = useState<'arrived' | 'pick' | 'sent'>(trip ? 'arrived' : 'pick');
  const [kind, setKind] = useState<Kind>('water');
  const [depth, setDepth] = useState<Depth | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => headingRef.current?.focus(), [screen]);

  const submit = async () => {
    if (sending) return;
    if (kind === 'water' && !depth) {
      setError(copy.repDepthFirst);
      return;
    }
    setError('');
    setSending(true);
    const result = await onReport({ kind, depth: kind === 'water' ? depth : null });
    setSending(false);
    if (result === 'saved') setScreen('sent');
    else if (result !== 'cancelled') setError({ limit: copy.repLimit, noPlace: copy.repNoPlace, failed: copy.repFailed }[result]);
  };

  const leavePick = () => (trip ? setScreen('arrived') : onDone());

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      if (screen === 'pick' && !sending) leavePick();
      else if (screen !== 'pick') onDone();
    } else if (event.key === 'Tab') {
      const items = rootRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])');
      if (!items?.length) return;
      const edge = event.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement !== edge) return;
      (event.shiftKey ? items[items.length - 1] : items[0]).focus();
    } else return;
    event.preventDefault();
  };

  return (
    <div className="tut-dim trip-dim" hidden={hidden}>
      <div className="tut trip" ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="tripTitle" onKeyDown={onKeyDown}>
        <header className="tut-head">
          <img src={`${import.meta.env.BASE_URL}chrok-logo.png`} alt="CHROK" height={32} />
          <span className="trip-tag">{screen === 'arrived' ? copy.tripSummary : copy.repTitle}</span>
        </header>

        {screen !== 'pick' && (
          <>
            <div className="tut-pics" aria-hidden="true">
              <img className="on" src={picture(screen === 'arrived' ? 'find-a-drier-way' : 'help-your-community')} alt="" draggable={false} />
            </div>
            <div className="tut-text">
              <p className="trip-status">{screen === 'arrived' ? copy.tripComplete : demo ? copy.demoSentStatus : copy.repSent}</p>
              <h1 id="tripTitle" ref={headingRef} tabIndex={-1}>
                {screen === 'arrived' ? copy.tripArrived : demo ? copy.demoSentTitle : copy.repThanks}
              </h1>
              <p>{screen === 'arrived' ? trip?.place : !demo ? copy.repThanksBody : demo.spot ? copy.demoSentBody : copy.demoNoMarker}</p>
              {screen === 'sent' && demo?.spot?.example && <p>{copy.demoExample}</p>}
              {screen === 'arrived' && trip && <p className="trip-facts">{`${trip.minutes} ${copy.min}, ${trip.km.toFixed(1)} ${copy.km}`}</p>}
            </div>
            <div className="trip-acts">
              {screen === 'arrived' && (
                <button type="button" className="go" onClick={() => setScreen('pick')}>
                  {copy.repOpen}
                </button>
              )}
              <button type="button" className={screen === 'arrived' ? 'go trip-quiet' : 'go'} onClick={onDone}>
                {screen === 'arrived' ? copy.tripDone : copy.repBackToMap}
              </button>
            </div>
          </>
        )}

        {screen === 'pick' && (
          <>
            <div className="trip-pick">
              <h1 id="tripTitle" ref={headingRef} tabIndex={-1}>
                {copy.repAsk}
              </h1>
              <p>{copy.repSafe}</p>
              <div className="trip-opts" role="group" aria-labelledby="tripTitle">
                {KINDS.map((k) => (
                  <button key={k} type="button" className="trip-opt" aria-pressed={kind === k} disabled={sending} onClick={() => { setKind(k); setError(''); }}>
                    <b>{copy.repKinds[k][0]}</b>
                    <span>{copy.repKinds[k][1]}</span>
                  </button>
                ))}
              </div>
              {kind === 'water' && (
                <>
                  <h2 id="tripDepth">{copy.repHowDeep}</h2>
                  <div className="trip-depths" role="group" aria-labelledby="tripDepth">
                    {DEPTHS.map((d) => (
                      <button key={d} type="button" className="trip-opt" aria-pressed={depth === d} disabled={sending} onClick={() => { setDepth(d); setError(''); }}>
                        <b>{copy.repDepths[d]}</b>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="trip-acts">
              <p className="trip-privacy">{demo ? copy.demoPrivacy : copy.repPrivacy}</p>
              {error && <p className="trip-error" role="alert">{error}</p>}
              <button type="button" className={`go${sending ? ' is-loading' : ''}`} disabled={sending} onClick={() => void submit()}>
                {locating ? copy.repFinding : sending ? copy.repSending : copy.repSubmit}
              </button>
              <button type="button" className="go trip-quiet" disabled={sending} onClick={leavePick}>
                {copy.back}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
