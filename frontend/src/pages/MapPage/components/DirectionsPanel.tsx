import { memo, useMemo } from 'react';
import { timeText } from '../../../i18n';
import { FORECAST_STEPS, levelOf } from '../../../lib/floodRisk';
import { spots } from '../../../services/floodData';
import { nearbySpot } from '../../../lib/nearbyWater';
import type { RouteRole } from '../../../lib/routeService';
import type { RouteWater } from '../../../lib/routeWater';
import type { RouteKind, RouteModel } from '../../../types';
import { UI_LEVEL_COLOR } from '../uiLevel';
import { isTooDeep, highestPartReached } from '../waterline';
import { useView } from '../ViewContext';
import { ForecastSegment } from './ForecastSegment';

interface DirectionsPanelProps {
  route: RouteModel;
  selected: RouteKind;
  loading?: boolean;
  /** When the forecast on screen last changed. */
  updatedAt: Date;
  onSelectRoute: (kind: RouteKind) => void;
  onSelectStep: (step: number) => void;
  onStart: () => void;
  onRetry: () => void;
}

const distanceOf = (route: RouteModel, kind: RouteKind): number =>
  kind === 'fast' ? route.fk : kind === 'alt' ? route.ak : route.dk;

interface RouteFacts {
  kind: RouteKind;
  role: RouteRole;
  minutes: number;
  water: RouteWater;
  km: number;
  /** Deeper at the next step than now. */
  rising: boolean;
}

const ROUTE_NAME: Record<RouteRole, 'routeDry' | 'routeLeastWater' | 'routeShortest' | 'routeOther'> = {
  dry: 'routeDry',
  leastWater: 'routeLeastWater',
  shortest: 'routeShortest',
  other: 'routeOther',
};

const START_LABEL: Record<RouteRole, 'startDry' | 'startLeastWater' | 'startShortest' | 'startOther'> = {
  dry: 'startDry',
  leastWater: 'startLeastWater',
  shortest: 'startShortest',
  other: 'startOther',
};

/** Best route first (Plov Chrok or least water), then the shortest, then any other. */
const ROLE_ORDER: Record<RouteRole, number> = { dry: 0, leastWater: 0, shortest: 1, other: 2 };

const RouteCard = memo(function RouteCard({
  facts,
  selected,
  loading,
  onSelect,
}: {
  facts: RouteFacts;
  selected: RouteKind;
  loading?: boolean;
  onSelect: (kind: RouteKind) => void;
}) {
  const view = useView();
  const { copy, step, mode } = view;
  const { kind, role, minutes, water, km, rising } = facts;
  const at =
    water.cm <= 0
      ? copy.noWaterRoute
      : water.spot !== null && spots[water.spot]
        ? copy.waterAt(water.cm, view.nameOf(spots[water.spot]))
        : copy.waterOnWay(water.cm);
  const waterLine = water.cm > 0 && rising ? copy.stillRising(at) : at;
  const isSelected = selected === kind;
  /* The chosen card says which part of the vehicle the water is over, once it is too deep. */
  const part = isSelected && isTooDeep(water.cm, mode) ? highestPartReached(copy, water.cm, mode) : null;

  return (
    <button className={`route${loading ? ' is-loading' : ''}`} aria-pressed={isSelected} data-kind={kind} onClick={() => onSelect(kind)}>
      <span className="rn">{copy[ROUTE_NAME[role]]}</span>
      <span className="eta">
        {minutes} {copy.min}
      </span>
      <span className="rw" style={{ color: UI_LEVEL_COLOR[levelOf(water.cm)] }}>
        {waterLine}
      </span>
      {part ? (
        <span className="rw" style={{ color: UI_LEVEL_COLOR[levelOf(water.cm)] }}>
          {copy.lineOver(part)}
        </span>
      ) : null}
      <span className="m">{copy.routeMeta(`${km.toFixed(1)} ${copy.km}`, view.clock(step * 15 + minutes))}</span>
    </button>
  );
});

/** The directions panel: when to leave, the forecast, 1-3 route cards, and Start. */
export const DirectionsPanel = memo(function DirectionsPanel({ route, selected, loading, updatedAt, onSelectRoute, onSelectStep, onStart, onRetry }: DirectionsPanelProps) {
  const view = useView();
  const { copy, floodRev, step, lang } = view;
  const isInitialLoading = Boolean(route.placeholder);
  const isBusy = Boolean(loading || isInitialLoading);
  const kinds = route.availableKinds?.length ? route.availableKinds : (['dry', 'fast'] as RouteKind[]);
  /* Names are given among the cards on screen, so "Plov Chrok" never goes to a hidden one. */
  const cards = view.cardKinds(route, selected);
  const roles = view.roles(route, cards);
  const facts: RouteFacts[] = kinds.map((kind) => ({
    kind,
    role: roles.get(kind) ?? 'other',
    minutes: view.eta(route, kind),
    water: view.water(route, kind),
    km: distanceOf(route, kind),
    rising: step < FORECAST_STEPS.length - 1 && view.water(route, kind, step + 1).cm > view.water(route, kind).cm,
  }));
  const shown = facts
    .filter((f) => roles.has(f.kind))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
  const allWater = shown.length > 0 && shown.every((f) => f.water.cm > 0);
  const leave = step === 0 ? copy.leaveNowAt(view.clock(0)) : copy.leaveAtTime(view.clock(step * 15));
  const selectedFacts = facts.find((f) => f.kind === selected);
  /* The slider shows the selected route's water at every step, from the same source as the cards. */
  const routeDepths = useMemo(
    () => FORECAST_STEPS.map((s) => view.water(route, selected, s).cm),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [route, selected, floodRev, view.water],
  );
  /* A dry road can still end near water: say so, instead of leaving "No water on the way" alone. */
  const path = route[selected];
  const stopSpot = !isInitialLoading && path?.length ? nearbySpot(path[path.length - 1], spots) : null;
  const stopCm = stopSpot?.d[step] ?? 0;
  const stopNote = stopSpot && stopCm > 0 && selectedFacts?.water.cm === 0 ? copy.nearStop(stopCm, view.nameOf(stopSpot)) : null;
  /* Still a placeholder with nothing loading: the planner gave no route, so nothing is known about the water. */
  if (isInitialLoading && !loading) {
    return (
      <>
        <h2 className="dir-when">{leave}</h2>
        <p className="dir-leave" role="alert">{copy.lvFail}</p>
        <button className="go" id="go" onClick={onRetry}>
          {copy.tryAgain}
        </button>
      </>
    );
  }
  return (
    <>
      {allWater && !isInitialLoading ? (
        <>
          <h2 className="dir-title">{copy.allWater}</h2>
          <p className="dir-leave">{leave}</p>
        </>
      ) : (
        <h2 className="dir-when">{leave}</h2>
      )}
      <ForecastSegment depths={routeDepths} showDepths={false} onSelect={onSelectStep} />
      {!isInitialLoading &&
        shown.map((f) => <RouteCard key={f.kind} facts={f} selected={selected} loading={loading} onSelect={onSelectRoute} />)}
      {stopNote ? <p className="dir-leave">{stopNote}</p> : null}
      <button className={`go${isBusy ? ' is-loading' : ''}`} id="go" disabled={isBusy} onClick={onStart}>
        {isBusy ? <span className="btn-spin" aria-hidden="true" /> : null}
        {isBusy ? copy.calculating : selectedFacts ? copy[START_LABEL[selectedFacts.role]] : copy.start}
      </button>
      <p className="home-src">{copy.demoUpdated(timeText(lang, updatedAt))}</p>
    </>
  );
});
