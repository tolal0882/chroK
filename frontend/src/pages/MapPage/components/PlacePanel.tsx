import { memo } from 'react';
import { Icon } from '../../../components/Icon';
import { placeLabelIcon, type PlaceLabel } from '../../../lib/placeLabels';
import type { Place, PlaceRecord, Ref, Shelter } from '../../../types';
import { useView } from '../ViewContext';

interface PlacePanelProps {
  target: Ref;
  saved: Record<string, boolean>;
  starting?: boolean;
  onDirections: () => void;
  onStart: () => void;
  onSave: () => void;
  onShare: () => void;
  label?: PlaceLabel;
  onLabel: (record: PlaceRecord) => void;
  onReminder: (record: PlaceRecord) => void;
  reminderLabel?: string;
  reminderDisabled?: boolean;
}

/** Place detail: title and actions. */
export const PlacePanel = memo(function PlacePanel({ target, saved, starting, onDirections, onStart, onSave, onShare, label, onLabel, onReminder, reminderLabel, reminderDisabled }: PlacePanelProps) {
  const view = useView();
  const { copy } = view;
  const record = view.resolve(target);
  const kind = target.kind;
  const subtitle =
    kind === 'h' ? `${copy.type[(record as Shelter).ty]}, ${copy.open}` : (record as Place).sub || copy.type.p;
  const isSaved = Boolean(saved[kind + target.i]);
  const labelIcon = label ? placeLabelIcon(label.type) : 'pin';

  return (
    <>
      <div>
        <h1 className="h1">{view.nameOf(record)}</h1>
        <div className="sub">
          {subtitle}, {view.distance(record)} {copy.away}
        </div>
      </div>
      <div className="acts">
        <button className="act pri" id="pDir" onClick={onDirections}>
          {copy.dir}
        </button>
        <button className={`act${starting ? ' is-loading' : ''}`} id="pStart" disabled={starting} onClick={onStart}>
          {starting ? <span className="btn-spin dark" aria-hidden="true" /> : null}
          {starting ? copy.calculating : copy.start}
        </button>
        <button
          className={`act act-ico${isSaved ? ' on' : ''}`}
          id="pSave"
          aria-label={isSaved ? copy.saved : copy.save}
          aria-pressed={isSaved}
          title={isSaved ? copy.saved : copy.save}
          onClick={onSave}
        >
          <Icon name="star" style={isSaved ? { fill: 'currentColor' } : undefined} />
        </button>
        <button
          className="act act-ico"
          id="pShare"
          aria-label={copy.share}
          title={copy.share}
          onClick={onShare}
        >
          <Icon name="share" />
        </button>
      </div>
      <div className="place-extra-actions">
        <button type="button" className="act" onClick={() => onLabel(record)}>
          {labelIcon && <Icon name={labelIcon} />} {label ? copy.placeLabelEdit : copy.placeLabel}
        </button>
        <button type="button" className="act" disabled={reminderDisabled} onClick={() => onReminder(record)}>
          <Icon name="clock" /> {reminderLabel || copy.placeReminder}
        </button>
      </div>
    </>
  );
});
