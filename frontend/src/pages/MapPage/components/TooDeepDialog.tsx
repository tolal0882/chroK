import { memo, useEffect, useRef, type KeyboardEvent } from 'react';
import { spots } from '../../../services/floodData';
import { highestPartReached, vehicleOf } from '../waterline';
import { useView } from '../ViewContext';
import { VehicleWaterGauge } from './VehicleWaterGauge';

interface TooDeepDialogProps {
  open: boolean;
  depthCm: number;
  /** The flood spot with the deepest water, when known. */
  spot: number | null;
  onBack: () => void;
  onGo: () => void;
}

/**
 * Asks once more before starting a route whose water is over the vehicle's second mark
 * (a moto's exhaust). "Go back" is the main button; "Ride anyway" starts the route.
 */
export const TooDeepDialog = memo(function TooDeepDialog({ open, depthCm, spot, onBack, onGo }: TooDeepDialogProps) {
  const view = useView();
  const { copy, mode } = view;
  const backRef = useRef<HTMLButtonElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    backRef.current?.focus();
    return () => before?.focus?.();
  }, [open]);

  if (!open) return null;
  const vehicle = vehicleOf(mode);
  const place = spot !== null && spots[spot] ? view.nameOf(spots[spot]) : null;
  const part = highestPartReached(copy, depthCm, mode) ?? copy.parts[vehicle][1];

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onBack();
    } else if (event.key === 'Tab') {
      /* Keep focus on the two buttons while the question is open. */
      const first = backRef.current;
      const last = goRef.current;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  };

  return (
    <div className="deep-dim" onClick={onBack}>
      <div
        className="deep"
        role="dialog"
        aria-modal="true"
        aria-labelledby="deepTitle"
        aria-describedby="deepBody"
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="deep-grip" aria-hidden="true" />
        <div className="deep-warn">
          <h2 id="deepTitle">{copy.deepTitle(depthCm, part)}</h2>
          <p id="deepBody">{copy.deepBody[vehicle](place ?? copy.deepHere)}</p>
        </div>
        <VehicleWaterGauge depthCm={depthCm} mode={mode} />
        <button ref={backRef} type="button" className="go" onClick={onBack}>
          {copy.deepBack}
        </button>
        <button ref={goRef} type="button" className="deep-anyway" onClick={onGo}>
          {copy.deepGo[vehicle]}
        </button>
      </div>
    </div>
  );
});
