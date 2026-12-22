import { memo } from 'react';
import { kmOf, type RouteRole } from '../../../lib/routeService';
import type { RouteKind, RouteModel } from '../../../types';
import { useView } from '../ViewContext';

interface DirectionsPanelProps {
  route: RouteModel;
  selected: RouteKind;
  loading?: boolean;
  onSelectRoute: (kind: RouteKind) => void;
  onStart: () => void;
  onRetry: () => void;
}

const ROUTE_NAME = { shortest: 'routeShortest', other: 'routeOther' } as const satisfies Record<RouteRole, string>;
const START_LABEL = { shortest: 'startShortest', other: 'startOther' } as const satisfies Record<RouteRole, string>;
const ROLE_ORDER: Record<RouteRole, number> = { shortest: 1, other: 2 };

/** The directions panel: 1-3 route cards and Start. */
export const DirectionsPanel = memo(function DirectionsPanel({ route, selected, loading, onSelectRoute, onStart, onRetry }: DirectionsPanelProps) {
  const view = useView();
  const { copy } = view;
  const isInitialLoading = Boolean(route.placeholder);
  const isBusy = Boolean(loading || isInitialLoading);
  const cards = view.cardKinds(route, selected);
  const roles = view.roles(route, cards);
  const shown = [...roles].sort(([, a], [, b]) => ROLE_ORDER[a] - ROLE_ORDER[b]);
  const title = <h2 className="dir-when">{copy.leaveNowAt(view.clock(0))}</h2>;

  /* Still a placeholder with nothing loading: the planner gave no route, so nothing is known about the way. */
  if (isInitialLoading && !loading) {
    return (
      <>
        {title}
        <p className="dir-leave" role="alert">{copy.lvFail}</p>
        <button className="go" id="go" onClick={onRetry}>
          {copy.tryAgain}
        </button>
      </>
    );
  }
  return (
    <>
      {title}
      {!isInitialLoading &&
        shown.map(([kind, role]) => {
          const minutes = view.eta(route, kind);
          return (
            <button
              key={kind}
              className={`route${loading ? ' is-loading' : ''}`}
              aria-pressed={selected === kind}
              data-kind={kind}
              onClick={() => onSelectRoute(kind)}
            >
              <span className="rn">{copy[ROUTE_NAME[role]]}</span>
              <span className="eta">
                {minutes} {copy.min}
              </span>
              <span className="m">{copy.routeMeta(`${kmOf(route, kind).toFixed(1)} ${copy.km}`, view.clock(minutes))}</span>
            </button>
          );
        })}
      <button className={`go${isBusy ? ' is-loading' : ''}`} id="go" disabled={isBusy} onClick={onStart}>
        {isBusy ? <span className="btn-spin" aria-hidden="true" /> : null}
        {isBusy ? copy.calculating : copy[START_LABEL[roles.get(selected) ?? 'other']]}
      </button>
    </>
  );
});
