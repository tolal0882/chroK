import { memo } from 'react';
import { whenInLanguage } from '../../../i18n';
import { liveTitle, type LiveReports, type LiveSpot } from '../../../lib/liveReports';
import type { RainNow } from '../../../lib/rain';
import type { RainForecast } from '../../../lib/rainForecast';
import type { ReportedStreet, Reports } from '../../../lib/reportedStreets';
import { useView } from '../ViewContext';
import { RainSlider } from './RainSlider';

interface HomePanelProps {
  rain: RainNow;
  rainForecast: RainForecast;
  reportStatus: Reports['status'];
  /** Reported streets within 500 m, nearest first. Null when the position is not known. */
  nearby: ReportedStreet[] | null;
  liveStatus: LiveReports['status'];
  /** The nearest live rider report within 500 m. */
  liveNear?: LiveSpot;
  onWhereTo: () => void;
}

/** The home screen: flood reports near you, "Where to?", live rain, and the rain forecast. */
export const HomePanel = memo(function HomePanel({ rain, rainForecast, reportStatus, nearby, liveStatus, liveNear, onWhereTo }: HomePanelProps) {
  const { copy, lang } = useView();
  const nearest = nearby?.[0];
  let reports;
  if (reportStatus !== 'ok') {
    reports = <p className="home-body">{reportStatus === 'failed' ? copy.reportsFailed : copy.reportsLoading}</p>;
  } else if (!nearby) {
    reports = <p className="home-body">{copy.nearNoGps}</p>;
  } else if (nearest) {
    reports = (
      <>
        <p className="home-body">
          <b>{copy.nearTitle(nearest.street, copy.depthWord[nearest.depth], whenInLanguage(lang, nearest.when))}</b>
        </p>
        {nearby.length > 1 && <p className="home-src">{copy.nearMore(nearby.length - 1)}</p>}
      </>
    );
  } else if (liveNear) {
    reports = null;
  } else {
    reports = (
      <>
        <p className="home-body">
          {/* "No reports" is only true when the live ones loaded too. */}
          <b>{liveStatus === 'ok' ? copy.nearNone : liveStatus === 'failed' ? copy.liveFailed : copy.reportsLoading}</b>
        </p>
        <p className="home-src">{copy.notDry}</p>
      </>
    );
  }
  return (
    <>
      <div className="home-head">
        {liveNear && (
          <p className="home-body">
            <b>{liveTitle(copy, liveNear, Date.now())}</b>
          </p>
        )}
        {liveNear && <p className="home-src">{copy.liveNear} {liveNear.mixed && copy.liveMixed}</p>}
        {reports}
      </div>
      {/* On a phone the panel opens down to this button. Rain is under it: swipe up. */}
      <button className="go home-go" type="button" onClick={onWhereTo}>
        {copy.whereTo}
      </button>
      <div className="home-rain">
        <p className="home-body">
          {rain.status === 'ok' ? copy.rainLive(rain.mmPerHour) : rain.status === 'loading' ? copy.rainLoading : copy.rainNone}
        </p>
      </div>
      <RainSlider forecast={rainForecast} />
    </>
  );
});
