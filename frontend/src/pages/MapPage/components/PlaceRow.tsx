import { memo, type ReactNode } from 'react';
import { Icon } from '../../../components/Icon';
import type { IconName } from '../../../components/icons';
import { SHICON } from '../../../data/places';
import type { Place, Ref, Shelter } from '../../../types';
import { useView } from '../ViewContext';

interface PlaceRowProps {
  target: Ref;
  /** Replaces the trailing distance (used for the "recent" clock icon). */
  right?: ReactNode;
  onOpen: (ref: Ref) => void;
}

/** One tappable result row for a place or shelter. */
export const PlaceRow = memo(function PlaceRow({ target, right, onOpen }: PlaceRowProps) {
  const view = useView();
  const { copy } = view;
  const record = view.resolve(target);

  let icon: IconName = 'pin';
  let subtitle: string;
  if (target.kind === 'h') {
    const shelter = record as Shelter;
    icon = SHICON[shelter.ty] as IconName;
    subtitle = copy.type[shelter.ty];
  } else {
    subtitle = (record as Place).sub || copy.type.p;
  }

  return (
    <button className="row" onClick={() => onOpen(target)}>
      <span className="ic">
        <Icon name={icon} />
      </span>
      <span>
        <span className="t">{view.nameOf(record)}</span>
        <span className="m">{subtitle}</span>
      </span>
      <span className="r">{right ?? view.distance(record)}</span>
    </button>
  );
});
