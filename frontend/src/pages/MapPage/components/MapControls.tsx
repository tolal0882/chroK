import { memo } from 'react';
import { Icon } from '../../../components/Icon';
import { COMPASS_SVG } from '../../../components/icons';
import type { IconName } from '../../../components/icons';
import type { AreaFile } from '../../../lib/areas';
import type { SimStatus } from '../../../lib/floodSim';
import type { Reports } from '../../../lib/reportedStreets';
import type { LayerName } from '../../../types';
import { useLocale } from '../ViewContext';

const LAYER_ROWS: [LayerName, IconName, 'lPlaces' | 'l3d'][] = [
  ['places', 'pin', 'lPlaces'],
  ['b3d', 'cube', 'l3d'],
];

/** Map data with a source. Each gets a full row, because the names are long. */
const DATA_ROWS = [
  ['sim', 'cloud', 'lSim'],
  ['reported', 'drop', 'lReported'],
  ['districts', 'map', 'lDistricts'],
  ['lostWater', 'cloud', 'lLostWater'],
] as const;

const COMPASS_HTML = { __html: COMPASS_SVG };
const HIDDEN_FAB_STYLE = { opacity: 0, pointerEvents: 'none' } as const;

export type LocateMode = 'idle' | 'located' | 'compass';

interface MapControlsProps {
  hidden: boolean;
  showLay: boolean;
  lay: Record<LayerName, boolean>;
  /** On the route screen the reported streets always show and the simulation never does, so neither has a row. */
  onRoute: boolean;
  simStatus: SimStatus;
  reportStatus: Reports['status'];
  areaStatus: Record<'districts' | 'lostWater', AreaFile['status']>;
  wide: boolean;
  hideFabs: boolean;
  mapFailed: boolean;
  locateMode: LocateMode;
  onToggleLayerPanel: () => void;
  onToggleLayer: (name: LayerName) => void;
  onLocate: () => void;
}

/** Right-hand buttons, the layers popover, and the combined Google Maps–style Locate/Compass button. */
export const MapControls = memo(function MapControls(props: MapControlsProps) {
  const { hidden, showLay, lay, locateMode } = props;
  const { copy } = useLocale();

  const locateLabel = locateMode === 'compass' ? copy.north : copy.yourLoc;

  return (
    <>
      <div className="fab-r high" id="fabTop" hidden={hidden}>
        <button className="rb glass" id="layBtn" aria-label={copy.layers} onClick={props.onToggleLayerPanel}>
          <Icon name="layers" />
        </button>
      </div>

      <div className="layers glass" id="layers" hidden={!showLay}>
        <h3>{copy.layers}</h3>
        {DATA_ROWS.filter(([name]) => !props.onRoute || (name !== 'sim' && name !== 'reported')).map(([name, icon, label]) => {
          const failed = lay[name] && (name === 'sim' ? props.simStatus : name === 'reported' ? props.reportStatus : props.areaStatus[name]) === 'failed';
          return (
            <button key={name} className="lay trow" aria-pressed={lay[name]} onClick={() => props.onToggleLayer(name)}>
              <span className="sq">
                <Icon name={icon} />
              </span>
              <span className="tx">
                {copy[label]}
                {failed && <small role="alert">{name === 'sim' ? copy.simFailed : name === 'reported' ? copy.reportsFailed : copy.layerFailed}</small>}
              </span>
              <span className="sw" aria-hidden="true" />
            </button>
          );
        })}
        {LAYER_ROWS.map(([name, icon, label]) => (
          <button key={name} className="lay" aria-pressed={lay[name]} aria-label={copy[label]} onClick={() => props.onToggleLayer(name)}>
            <span className="sq">
              <Icon name={icon} />
            </span>
            {copy[label]}
          </button>
        ))}
      </div>

      <div
        className="fab-r low"
        id="fabBot"
        hidden={hidden}
        style={props.hideFabs ? HIDDEN_FAB_STYLE : undefined}
      >
        <button
          className={`rb glass${locateMode !== 'idle' ? ' on' : ''}`}
          id="locate"
          aria-label={locateLabel}
          title={locateLabel}
          aria-pressed={locateMode !== 'idle'}
          onClick={props.onLocate}
        >
          {locateMode === 'compass' ? (
            <span dangerouslySetInnerHTML={COMPASS_HTML} />
          ) : locateMode === 'located' ? (
            <Icon name="nav" />
          ) : (
            <Icon name="locate" />
          )}
        </button>
      </div>
    </>
  );
});
