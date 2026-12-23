import { memo, useEffect, useRef } from 'react';
import { Icon } from '../../../components/Icon';
import { liveTitle, type LiveSpot } from '../../../lib/liveReports';
import { useLocale } from '../ViewContext';

/** What riders reported at one spot. */
export const LiveCard = memo(function LiveCard({ spot, simulated, example, onClose }: {
  spot: LiveSpot;
  /** From Demo mode. */
  simulated?: boolean;
  example?: boolean;
  onClose: () => void;
}) {
  const { copy } = useLocale();
  const title = liveTitle(copy, spot, Date.now());
  return (
    <section className={`street-card glass${simulated ? ' simulated' : ''}`} role="dialog" aria-label={simulated ? `${copy.demoTag}: ${title}` : title}>
      <header>
        <div>
          {simulated && <b className="demo-tag">{copy.demoTag}</b>}
          <h2>{title}</h2>
          {example && <p>{copy.demoExample}</p>}
        </div>
        <button type="button" aria-label={copy.closeCard} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {spot.depth && (
        <p className="street-depth">
          <i data-depth={spot.depth} aria-hidden="true" />
          <b>{copy.liveDepth(copy.repDepths[spot.depth])}</b>
        </p>
      )}
      {spot.mixed && <p>{copy.liveMixed}</p>}
      <p className="street-note">{simulated ? copy.demoNote : copy.liveNotChecked}</p>
    </section>
  );
});

/** GPS is off or not exact: the rider moves the map until the pin is on the road. */
export function PinPicker({ onUse, onCancel }: { onUse: () => void; onCancel: () => void }) {
  const { copy } = useLocale();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <div
      className="pin-pick"
      role="dialog"
      aria-labelledby="pinTitle"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') onCancel();
      }}
    >
      <span className="dest-pin pin-here" aria-hidden="true">
        <Icon name="pin" />
      </span>
      <div className="pin-bar glass">
        <h2 id="pinTitle" ref={headingRef} tabIndex={-1}>
          {copy.pinTitle}
        </h2>
        <p>{copy.pinBody}</p>
        <button type="button" className="go" onClick={onUse}>
          {copy.pinUse}
        </button>
        <button type="button" className="go trip-quiet" onClick={onCancel}>
          {copy.back}
        </button>
      </div>
    </div>
  );
}
