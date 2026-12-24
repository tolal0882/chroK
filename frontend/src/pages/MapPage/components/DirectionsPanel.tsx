import { liveTitle } from '../../../lib/liveReports';
import { memo } from 'react';
import { formatDistance } from '../../../i18n';
import type { Reports } from '../../../lib/reportedStreets';
import { kmOf, type RouteRole } from '../../../lib/routeService';
import type { RouteKind, RouteModel } from '../../../types';
import { useView } from '../ViewContext';

interface DirectionsPanelProps {
  route: RouteModel;
  selected: RouteKind;
  loading?: boolean;
  reportStatus: Reports['status'];
  onSelectRoute: (kind: RouteKind) => void;
  onStart: () => void;
  onRetry: () => void;
}

const ROUTE_NAME = { plovChrok: 'routePlov', shortest: 'routeShortest', other: 'routeOther' } as const satisfies Record<RouteRole, string>;
const START_LABEL = { plovChrok: 'startPlov', shortest: 'startShortest', other: 'startOther' } as const satisfies Record<RouteRole, string>;
const ROLE_ORDER: Record<RouteRole, number> = { plovChrok: 0, shortest: 1, other: 2 };

/** The directions panel: 1-3 route cards and Start. */
export const DirectionsPanel = memo(function DirectionsPanel({ route, selected, loading, reportStatus, onSelectRoute, onStart, onRetry }: DirectionsPanelProps) {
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
          const report = view.reportFor(route, kind);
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
              {role === 'plovChrok' && report && report.avoids.length > 0 && (
                <span className="rw">{copy.routeAvoids(report.avoids.join(', '))}</span>
              )}
              {report?.uses.map(({ street, meters }, index) => (
                <span key={index} className="rw rw-report">
                  <i data-depth={street.depth} aria-hidden="true" />
                  {copy.routeCrosses(street.street, copy.depthWord[street.depth], formatDistance(view.lang, meters))}
                </span>
              ))}
              {report?.nearbyLive.map((spot) => (
                <span key={spot.at.join(',')} className="rw rw-report">
                  {copy.nearRouteReport(liveTitle(copy, spot, Date.now()))}
                </span>
              ))}
              {reportStatus === 'ok' && report && !report.uses.length && !report.nearbyLive.length &&
                <span className="rw">{copy.routeNoReports}</span>}
            </button>
          );
        })}
      {!isInitialLoading && reportStatus !== 'ok' && (
        <p className="dir-leave" role={reportStatus === 'failed' ? 'alert' : 'status'}>{reportStatus === 'failed' ? copy.reportsFailed : copy.reportsLoading}</p>
      )}
      {shown.some(([kind]) => view.reportFor(route, kind)?.uses.length === 0) && <p className="dir-note">{copy.notDry}</p>}
      <button className={`go${isBusy ? ' is-loading' : ''}`} id="go" disabled={isBusy} onClick={onStart}>
        {isBusy ? <span className="btn-spin" aria-hidden="true" /> : null}
        {isBusy ? copy.calculating : copy[START_LABEL[roles.get(selected) ?? 'other']]}
      </button>
    </>
  );
});
