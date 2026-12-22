import { memo } from 'react';
import type { RainNow } from '../../../lib/rain';
import { useView } from '../ViewContext';

interface HomePanelProps {
  rain: RainNow;
  onWhereTo: () => void;
}

/** The home screen: live rain and "Where to?". */
export const HomePanel = memo(function HomePanel({ rain, onWhereTo }: HomePanelProps) {
  const { copy } = useView();
  return (
    <>
      <div className="home-head">
        <p className="home-body">
          {rain.status === 'ok' ? copy.rainLive(rain.mmPerHour) : rain.status === 'loading' ? copy.rainLoading : copy.rainNone}
        </p>
      </div>
      <button className="go home-go" type="button" onClick={onWhereTo}>
        {copy.whereTo}
      </button>
    </>
  );
});
