import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../../components/Icon';
import type { FloodReport } from '../../../services/apiClient';
import { useLocale } from '../ViewContext';

type Kind = FloodReport['kind'];
type Depth = NonNullable<FloodReport['depth']>;

const KINDS: Kind[] = ['water', 'blocked', 'receded'];
const DEPTHS: Depth[] = ['ankle', 'hub', 'knee'];
const picture = (name: string) => `${import.meta.env.BASE_URL}tutorial/${name}.svg`;

interface ArrivalPanelProps {
  /** Where the trip ended. A report is saved for this place. */
  place: string;
  minutes: number;
  km: number;
  /** Resolves true only when the server really saved the report. */
  onReport: (report: FloodReport) => Promise<boolean>;
  onDone: () => void;
}

/** After a ride: the trip summary, then an optional report of the road here. */
export function ArrivalPanel({ place, minutes, km, onReport, onDone }: ArrivalPanelProps) {
  const { copy } = useLocale();
  const [screen, setScreen] = useState<'arrived' | 'pick' | 'sent'>('arrived');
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
    const saved = await onReport({ kind, depth: kind === 'water' ? depth : null });
    setSending(false);
    if (saved) setScreen('sent');
    else setError(copy.repFailed);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      if (screen === 'pick' && !sending) setScreen('arrived');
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
    <div className="tut-dim trip-dim">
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
              <p className="trip-status">{screen === 'arrived' ? copy.tripComplete : copy.repSent}</p>
              <h1 id="tripTitle" ref={headingRef} tabIndex={-1}>
                {screen === 'arrived' ? copy.tripArrived : copy.repThanks}
              </h1>
              <p>{screen === 'arrived' ? place : copy.repThanksBody(place)}</p>
              {screen === 'arrived' && <p className="trip-facts">{`${minutes} ${copy.min}, ${km.toFixed(1)} ${copy.km}`}</p>}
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
              <p className="trip-place">
                <Icon name="pin" /> {place}
              </p>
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
              {error && <p className="trip-error" role="alert">{error}</p>}
              <button type="button" className={`go${sending ? ' is-loading' : ''}`} disabled={sending} onClick={() => void submit()}>
                {sending ? copy.repSending : copy.repSubmit}
              </button>
              <button type="button" className="go trip-quiet" disabled={sending} onClick={() => setScreen('arrived')}>
                {copy.back}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
