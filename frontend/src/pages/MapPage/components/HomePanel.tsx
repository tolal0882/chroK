import { memo } from 'react';
import { whenInLanguage } from '../../../i18n';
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
  onWhereTo: () => void;
}

/** The home screen: flood reports near you, live rain, the rain forecast, and "Where to?". */
export const HomePanel = memo(function HomePanel({ rain, rainForecast, reportStatus, nearby, onWhereTo }: HomePanelProps) {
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
  } else {
    reports = (
      <>
        <p className="home-body">
          <b>{copy.nearNone}</b>
        </p>
        <p className="home-src">{copy.notDry}</p>
      </>
    );
  }
  return (
    <>
      <div className="home-head">
        {reports}
        <p className="home-body">
          {rain.status === 'ok' ? copy.rainLive(rain.mmPerHour) : rain.status === 'loading' ? copy.rainLoading : copy.rainNone}
        </p>
      </div>
      <RainSlider forecast={rainForecast} />
      <button className="go home-go" type="button" onClick={onWhereTo}>
        {copy.whereTo}
      </button>
    </>
  );
});
