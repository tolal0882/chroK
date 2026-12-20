import { memo, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { timeText } from '../../../i18n';
import type { LeaveOption } from '../../../lib/leaveTime';
import { spots } from '../../../services/floodData';
import { useView } from '../ViewContext';

interface LeavePanelProps {
  /** Now, +15 and +30 min. */
  options: LeaveOption[];
  updatedAt: Date;
  onPick: (step: number) => void;
  onView: () => void;
}

const toneOf = (cm: number) => `var(--ui-${cm >= 25 ? 'danger' : cm >= 10 ? 'watch' : 'safe'})`;

/** "When to leave": the best route for leaving now, in 15 and in 30 minutes, as one radio group. */
export const LeavePanel = memo(function LeavePanel({ options, updatedAt, onPick, onView }: LeavePanelProps) {
  const { copy, lang, step, clock, nameOf } = useView();
  const pick = Math.min(2, step);
  const groupRef = useRef<HTMLDivElement>(null);

  const choose = (next: number) => {
    onPick(next);
    requestAnimationFrame(() => groupRef.current?.querySelector<HTMLButtonElement>(`[data-s="${next}"]`)?.focus());
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const move = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (!move) return;
    e.preventDefault();
    choose((pick + move + 3) % 3);
  };

  const picked = options[pick];

  return (
    <section className="ff lv" aria-labelledby="lvTitle">
      <h2 id="lvTitle">{copy.lvTitle}</h2>
      <p className="lv-sub">{copy.lvSub}</p>
      <div role="radiogroup" aria-labelledby="lvTitle" ref={groupRef} onKeyDown={onKeyDown}>
        {options.map((option, s) => {
          const label = s ? clock(s * 15) : copy.fcNowAt(clock(0));
          let detail: string;
          let tone = 'var(--ui-mute)';
          let minutes = '';
          if (option.status === 'ok') {
            const arrive = clock(s * 15 + option.minutes);
            const place = option.spot !== null && spots[option.spot] ? nameOf(spots[option.spot]) : '';
            detail = option.cm
              ? place
                ? copy.lvWetAt(option.cm, place, arrive)
                : copy.lvWet(option.cm, arrive)
              : option.plov
                ? copy.lvPlov(arrive)
                : copy.lvNone(arrive);
            tone = toneOf(option.cm);
            minutes = `${option.minutes} ${copy.min}`;
          } else {
            detail = option.status === 'fail' ? copy.lvFail : copy.calculating;
          }
          return (
            <button
              key={s}
              type="button"
              className="lv-opt"
              role="radio"
              aria-checked={s === pick}
              tabIndex={s === pick ? 0 : -1}
              data-s={s}
              data-status={option.status}
              style={{ '--lv': tone } as CSSProperties}
              onClick={() => choose(s)}
            >
              <span>
                {label}
                <small>{detail}</small>
              </span>
              {minutes ? <b>{minutes}</b> : null}
            </button>
          );
        })}
      </div>
      <p className="ff-src">{copy.demoUpdated(timeText(lang, updatedAt))}</p>
      <button type="button" className="go ff-go" disabled={picked?.status !== 'ok'} onClick={onView}>
        {copy.lvView(clock(pick * 15))}
      </button>
    </section>
  );
});
