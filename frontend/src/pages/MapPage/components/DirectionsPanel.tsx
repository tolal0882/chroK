import { memo, useMemo } from 'react';
import { FORECAST_STEPS, levelOf } from '../../../lib/floodRisk';
import { spots } from '../../../services/floodData';
import type { RouteRole } from '../../../lib/routeService';
import type { RouteWater } from '../../../lib/routeWater';
import type { RouteKind, RouteModel } from '../../../types';
import { UI_LEVEL_COLOR } from '../uiLevel';
import { useView } from '../ViewContext';
import { ForecastSegment } from './ForecastSegment';

interface DirectionsPanelProps {
  route: RouteModel;
  selected: RouteKind;
  loading?: boolean;
  onSelectRoute: (kind: RouteKind) => void;
  onSelectStep: (step: number) => void;
  onStart: () => void;
}

const distanceOf = (route: RouteModel, kind: RouteKind): number =>
  kind === 'fast' ? route.fk : kind === 'alt' ? route.ak : route.dk;

interface RouteFacts {
  kind: RouteKind;
  role: RouteRole;
  minutes: number;
  water: RouteWater;
  km: number;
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
  const { copy, step } = view;
  const { kind, role, minutes, water, km } = facts;
  const waterLine =
    water.cm <= 0
      ? copy.noWaterRoute
      : water.spot !== null && spots[water.spot]
        ? copy.waterAt(water.cm, view.nameOf(spots[water.spot]))
        : copy.waterOnWay(water.cm);

  return (
    <button className={`route${loading ? ' is-loading' : ''}`} aria-pressed={selected === kind} onClick={() => onSelect(kind)}>
      <span className="rn">{copy[ROUTE_NAME[role]]}</span>
      <span className="eta">
        {minutes} {copy.min}
      </span>
      <span className="rw" style={{ color: UI_LEVEL_COLOR[levelOf(water.cm)] }}>
        {waterLine}
      </span>
      <span className="m">{copy.routeMeta(`${km.toFixed(1)} ${copy.km}`, view.clock(step * 15 + minutes))}</span>
    </button>
  );
});

/** The directions panel: when to leave, the forecast, 1-3 route cards, and Start. */
export const DirectionsPanel = memo(function DirectionsPanel({ route, selected, loading, onSelectRoute, onSelectStep, onStart }: DirectionsPanelProps) {
  const view = useView();
  const { copy, floodRev, step } = view;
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
  }));
  const shown = facts.filter((f) => roles.has(f.kind));
  const selectedFacts = facts.find((f) => f.kind === selected);
  /* The slider shows the selected route's water at every step, from the same source as the cards. */
  const routeDepths = useMemo(
    () => FORECAST_STEPS.map((s) => view.water(route, selected, s).cm),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [route, selected, floodRev, view.water],
  );
  return (
    <>
      <h2 className="sec">{step === 0 ? copy.leaveNow : copy.leaveAt(view.clock(step * 15))}</h2>
      <ForecastSegment depths={routeDepths} onSelect={onSelectStep} />
      {!isInitialLoading &&
        shown.map((f) => <RouteCard key={f.kind} facts={f} selected={selected} loading={loading} onSelect={onSelectRoute} />)}
      <button className={`go${isBusy ? ' is-loading' : ''}`} id="go" disabled={isBusy} onClick={onStart}>
        {isBusy ? <span className="btn-spin" aria-hidden="true" /> : null}
        {isBusy ? copy.calculating : selectedFacts ? copy[START_LABEL[selectedFacts.role]] : copy.start}
      </button>
      <div className="note">{copy.demo}</div>
    </>
  );
});
