import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from '../../../components/Icon';
import type { IconName } from '../../../components/icons';
import { timeText } from '../../../i18n';
import { adviceKey, forecastFocus, trendOf } from '../../../lib/forecastPanel';
import { FORECAST_STEPS } from '../../../lib/floodRisk';
import type { RouteWater } from '../../../lib/routeWater';
import { spots } from '../../../services/floodData';
import { useView } from '../ViewContext';
import { VEHICLE_SPECS, vehicleOf } from '../waterline';

interface ForecastPanelProps {
  /** homeSummary().header: water on the way home, or the deepest street, at each step. */
  header: RouteWater[];
  /** Per step: there is a saved home and the Plov Chrok route home has no water on the map. */
  homeRouteDry: boolean[];
  updatedAt: Date;
  /** The big version: always on tablet and desktop, "Next hour" on phones. */
  big: boolean;
  wide: boolean;
  /** Something else opened (layers, menu): Play stops. */
  busy: boolean;
  onToggleBig: () => void;
  onSelectStep: (step: number) => void;
  /** Loads the map water for a step; resolves when it is ready to show. */
  onPreload: (step: number) => Promise<void>;
  onWhereTo: () => void;
}

const LAST = FORECAST_STEPS.length - 1;
const PLAY_MS = 1200;
/** The tallest bar is 50 cm, unless a step is deeper. */
const SCALE_CM = 50;

/** Each flood place has its own icon; any other place gets the water drop (same as the old home list). */
const PLACE_ICON: Record<string, IconName> = {
  'Phsar Steung Meanchey': 'placeDepo',
  'AEON Mall Sen Sok': 'placeDepo',
  'Steung Meanchey Sky Bridge': 'placeStreet',
  'Sisowath Quay, Chaktomuk': 'placeStreet',
};

const levelOf = (cm: number) => (cm >= 25 ? 'avoid' : cm >= 10 ? 'watch' : 'safe');
const toneOf = (cm: number) => `var(--ui-${cm >= 25 ? 'danger' : cm >= 10 ? 'watch' : 'safe'})`;
const bandOf = (cm: number) => (cm >= 25 ? 'deep' : cm >= 10 ? 'mid' : 'low');
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * The home screen flood forecast: one place, 5 bars from Now to +60 min, Play,
 * nearby streets, one advice line and the "Where to?" button.
 * The chosen step is the app's own step, so the map water and labels move with the bars.
 */
export const ForecastPanel = memo(function ForecastPanel({
  header,
  homeRouteDry,
  updatedAt,
  big,
  wide,
  busy,
  onToggleBig,
  onSelectStep,
  onPreload,
  onWhereTo,
}: ForecastPanelProps) {
  const view = useView();
  const { copy, lang, step, mode, clock, nameOf } = view;
  const chartRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const stepRef = useRef(step);
  stepRef.current = step;

  const focus = useMemo(
    () => forecastFocus(header, spots),
    // spots change in place when the live forecast arrives; floodRev tells us when.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [header, view.floodRev],
  );
  const { depths } = focus;
  const cm = depths[step] ?? 0;
  const trend = trendOf(depths, step);
  const trendWord = { now: copy.now, up: copy.fcUp, down: copy.fcDown, same: copy.fcSame }[trend];
  const place = focus.spot !== null ? nameOf(spots[focus.spot]) : copy.noWater;
  const time = clock(step * 15);
  const scale = Math.max(SCALE_CM, ...depths);

  /* ---------- Play ---------- */
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const timerRef = useRef(0);

  const stop = useCallback(() => {
    window.clearTimeout(timerRef.current);
    timerRef.current = 0;
    if (!playingRef.current) return;
    playingRef.current = false;
    setPlaying(false);
  }, []);

  const schedule = useCallback(() => {
    timerRef.current = window.setTimeout(async () => {
      if (!playingRef.current) return;
      const next = Math.min(LAST, stepRef.current + 1);
      /* The next water image was asked for one step ago; wait a little more only if it is still loading. */
      await Promise.race([onPreload(next), wait(800)]);
      if (!playingRef.current) return;
      onSelectStep(next);
      if (next >= LAST) {
        stop();
        return;
      }
      void onPreload(next + 1);
      schedule();
    }, PLAY_MS);
  }, [onPreload, onSelectStep, stop]);

  const togglePlay = () => {
    if (playingRef.current) {
      stop();
      return;
    }
    let from = stepRef.current;
    if (from >= LAST) {
      from = 0;
      onSelectStep(0);
    }
    playingRef.current = true;
    setPlaying(true);
    void onPreload(from + 1);
    schedule();
  };

  /* Play stops when something else opens, when the tab is hidden, and when the panel goes away. */
  useEffect(() => {
    if (busy) stop();
  }, [busy, stop]);
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [stop]);

  /* ---------- Tap, drag, keys ---------- */
  const select = (next: number) => onSelectStep(Math.max(0, Math.min(LAST, next)));
  const stepAt = (clientX: number) => {
    const rect = chartRef.current?.getBoundingClientRect();
    if (!rect) return stepRef.current;
    return Math.max(0, Math.min(LAST, Math.floor(((clientX - rect.left) / Math.max(1, rect.width)) * FORECAST_STEPS.length)));
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    stop();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    select(stepAt(e.clientX));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const next = stepAt(e.clientX);
    if (next !== stepRef.current) select(next);
  };
  const onPointerUp = () => {
    dragging.current = false;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = ({ ArrowRight: step + 1, ArrowUp: step + 1, ArrowLeft: step - 1, ArrowDown: step - 1, Home: 0, End: LAST } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault();
    stop();
    select(next);
  };

  /* ---------- Words ---------- */
  const vehicle = vehicleOf(mode);
  const advice = {
    deep: copy.fcDeep(copy.parts[vehicle][1]),
    avoid: copy.fcAvoid,
    dry: copy.fcDry,
    deeper: copy.fcDeeper,
    soon: copy.fcSoon,
    none: copy.fcNone,
  }[adviceKey(depths, step, VEHICLE_SPECS[vehicle].marks[1], homeRouteDry[step] ?? false)];

  const near = spots
    .map((s, i) => ({ i, cm: s.d[step] ?? 0 }))
    .filter((r) => r.i !== focus.spot && r.cm > 0)
    .sort((a, b) => b.cm - a.cm)
    .slice(0, 3);

  const isBig = big || wide;

  return (
    <section className={`ff${isBig ? ' big' : ''}`} aria-labelledby="ffTitle">
      <div className="ff-head">
        <h2 className="ff-title" id="ffTitle">
          {copy.storm}
        </h2>
        {wide ? null : (
          <button type="button" className="ff-more" aria-expanded={isBig} onClick={onToggleBig}>
            <span>{isBig ? copy.fcLess : copy.fcMore}</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 15l6-6 6 6" />
            </svg>
          </button>
        )}
      </div>

      <div className="ff-place">
        <span className="ff-name">{place}</span>
        <span className="ff-depth" data-trend={trend} style={{ '--lv': toneOf(cm) } as CSSProperties}>
          <b>{cm} cm</b>
          {step ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 18L18 6M9 6h9v9" />
            </svg>
          ) : null}
          <span>{trendWord}</span>
        </span>
      </div>

      <div
        className="ff-chart"
        ref={chartRef}
        role="slider"
        tabIndex={0}
        aria-label={copy.storm}
        aria-valuemin={0}
        aria-valuemax={60}
        aria-valuenow={step * 15}
        aria-valuetext={`${step ? time : copy.now}, ${place}, ${cm} cm, ${trendWord}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <div className="ff-rail" aria-hidden="true">
          <i style={{ '--at': step / LAST } as CSSProperties} />
        </div>
        {FORECAST_STEPS.map((i) => (
          <span
            key={i}
            className={`ff-col${i === step ? ' on' : i < step ? ' past' : ''}`}
            data-level={levelOf(depths[i] ?? 0)}
            style={{ '--v': Math.min(1, (depths[i] ?? 0) / scale) } as CSSProperties}
            aria-hidden="true"
          >
            <span className="ff-cm">{depths[i] ?? 0} cm</span>
            <span className="ff-well">
              <i className="ff-bar" />
            </span>
            <i className="ff-stop" />
            <span className="ff-t">{i ? clock(i * 15, true) : copy.now}</span>
          </span>
        ))}
      </div>

      <div className="ff-play">
        <button type="button" className="ff-playbtn" aria-label={playing ? copy.fcPause : copy.fcPlay} onClick={togglePlay}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M7 4.5v15L19 12z'} />
          </svg>
        </button>
        <span className="ff-time">{step ? copy.fcAt(time) : copy.fcNowAt(time)}</span>
        {step ? (
          <button
            type="button"
            className="ff-back"
            onClick={() => {
              stop();
              select(0);
              chartRef.current?.focus();
            }}
          >
            {copy.fcBackNow}
          </button>
        ) : null}
      </div>

      {near.length ? (
        <div className="ff-near">
          <h3>{step ? copy.fcNear(time) : copy.fcNearNow}</h3>
          {near.map((r) => (
            <div key={r.i} data-depth={bandOf(r.cm)}>
              <Icon name={PLACE_ICON[spots[r.i].n] ?? 'drop'} />
              <span>{nameOf(spots[r.i])}</span>
              <b>{r.cm} cm</b>
            </div>
          ))}
        </div>
      ) : null}

      <p className="ff-advice" aria-live="polite">
        {advice}
      </p>
      <p className="ff-src">{copy.demoUpdated(timeText(lang, updatedAt))}</p>
      <button type="button" className="go ff-go" onClick={onWhereTo}>
        {copy.whereTo}
      </button>
    </section>
  );
});
