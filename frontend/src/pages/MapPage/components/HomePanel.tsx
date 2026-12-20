import { memo } from 'react';
import { Icon } from '../../../components/Icon';
import type { IconName } from '../../../components/icons';
import { timeText } from '../../../i18n';
import type { HomeSummary } from '../../../lib/homeForecast';
import type { SavedKind, SavedPlaces } from '../../../lib/savedPlaces';
import { spots } from '../../../services/floodData';
import { useView } from '../ViewContext';

interface HomePanelProps {
  summary: HomeSummary;
  saved: SavedPlaces;
  updatedAt: Date;
  /** Tablet and desktop: the side panel keeps the "Where to?" box. */
  wide: boolean;
  onMain: () => void;
  onWhereTo: () => void;
  onOpenSpot: (index: number) => void;
  onOpenSaved: (kind: SavedKind) => void;
  onAddSaved: (kind: SavedKind) => void;
}

const SAVED_KINDS: SavedKind[] = ['home', 'work'];

/** Each flood place has its own icon; any other place gets the water drop. */
const PLACE_ICON: Record<string, IconName> = {
  'Phsar Depo': 'placeDepo',
  'Tuol Tompoung': 'placeTuolTompoung',
  'Mao Tse Toung × 155': 'placeJunction',
  'Olympic Stadium St.': 'placeStadium',
  'St. 63 × Sihanouk': 'placeTraffic',
  'St. 182 (Depo market)': 'placeStreet',
};

/** Water blue by depth: under 10 cm, from 10 cm, from 25 cm. The colors live in dashboard.css. */
const depthBand = (cm: number) => (cm >= 25 ? 'deep' : cm >= 10 ? 'mid' : 'low');

/**
 * The home screen answers "Can I go now, and which way?" in one of three versions:
 * water now, water coming, or dry. Swiping the phone sheet up shows the streets
 * with water, or the saved places when it is dry.
 */
export const HomePanel = memo(function HomePanel({ summary, saved, updatedAt, wide, onMain, onWhereTo, onOpenSpot, onOpenSaved, onAddSaved }: HomePanelProps) {
  const view = useView();
  const { copy, lang } = view;
  const hasHome = Boolean(saved.home);
  const place = summary.spot !== null && spots[summary.spot] ? view.nameOf(spots[summary.spot]) : '';
  const at = (step: number, short = false) => view.clock(step * 15, short);
  const where = summary.onWay ? copy.placeOnWay(place) : copy.placeAway(place, view.formatMeters(summary.distM));

  let title: string;
  let body = '';
  let main: string;
  if (summary.kind === 'now') {
    title = copy.homeNow(summary.cm);
    body = summary.onWay && summary.dryRoute ? `${where} ${copy.dryRouteTakes(summary.dryRoute.minutes)}` : where;
    main = !hasHome ? copy.whereTo : summary.onWay && summary.dryRoute ? copy.takeDry : summary.onWay ? copy.seeRoutesHome : copy.goHome;
  } else if (summary.kind === 'coming') {
    title = copy.homeComing(at(summary.step));
    body = summary.onWay && summary.leaveBy !== null ? `${where} ${copy.leaveBy(at(summary.leaveBy))}` : where;
    main = hasHome ? copy.goHomeNow : copy.whereTo;
  } else {
    title = copy.homeDry;
    body = summary.onWay && summary.allDry ? copy.homeDrySub : '';
    main = hasHome ? copy.goHome : copy.whereTo;
  }

  const listTitle = summary.kind === 'now' ? copy.floodedNow : copy.floodingSoon;
  const when = summary.kind === 'now' ? copy.nowShort : copy.byTime(at(summary.step, lang === 'km'));

  return (
    <>
      <div className="home-head">
        <h1 className="home-title">{title}</h1>
        {body ? <p className="home-body">{body}</p> : null}
        <p className="home-src">{copy.demoUpdated(timeText(lang, updatedAt))}</p>
      </div>
      <button className="go home-go" type="button" onClick={onMain}>
        {main}
      </button>
      {/* Without a saved home the main button is already "Where to?". */}
      {wide && hasHome ? (
        <button className="home-where" type="button" onClick={onWhereTo}>
          <Icon name="search" />
          <span>{copy.whereTo}</span>
        </button>
      ) : null}

      {summary.rows.length > 0 ? (
        <section className="home-list" aria-label={listTitle}>
          <h2 className="home-sec">{listTitle}</h2>
          <div className="list">
            {summary.rows.map((row) => (
              <button key={row.spot} type="button" className="row home-row home-flood" data-depth={depthBand(row.cm)} onClick={() => onOpenSpot(row.spot)}>
                <span className="ic" aria-hidden="true">
                  <Icon name={PLACE_ICON[spots[row.spot].n] ?? 'drop'} />
                </span>
                <span className="home-row-l">
                  <span className="t">{view.nameOf(spots[row.spot])}</span>
                  <span className="m">{row.onWay ? copy.onWayHome : copy.fromYou(view.formatMeters(row.distM))}</span>
                </span>
                <span className="home-row-r">
                  <span className="t home-depth">{row.cm} cm</span>
                  <span className="m">{when}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {summary.kind === 'dry' ? (
        <section className="home-list" aria-label={copy.yourPlaces}>
          <h2 className="home-sec">{copy.yourPlaces}</h2>
          <div className="list">
            {SAVED_KINDS.map((kind) => {
              const record = saved[kind];
              const label = kind === 'home' ? copy.placeHome : copy.placeWork;
              return (
                <button
                  key={kind}
                  type="button"
                  className="row home-row"
                  onClick={() => (record ? onOpenSaved(kind) : onAddSaved(kind))}
                >
                  <span className="ic" aria-hidden="true">
                    <Icon name={kind === 'home' ? 'home' : 'work'} />
                  </span>
                  <span className="home-row-l">
                    <span className="t">{record ? label : kind === 'home' ? copy.addHome : copy.addWork}</span>
                    {record ? <span className="m">{lang === 'km' && record.k ? record.k : record.n}</span> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </>
  );
});
