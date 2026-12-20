import { memo, useId } from 'react';
import { Icon } from '../../../components/Icon';
import { VEHICLE_ART, type GaugePoint } from '../vehicleArt';
import { MODE_KEYS, VEHICLE_SPECS } from '../waterline';
import { useView } from '../ViewContext';

interface VehicleWaterGaugeProps {
  depthCm: number;
  mode?: number;
  onSelectMode?: (mode: number) => void;
}

const TOP = 44;
const ROAD = 192;
/** Text rows, lowest mark first. */
const ROW_Y = [127, 96, 65];
/** The depth tag follows the water, but stays below the text rows and above the bottom edge. */
const TAG_MIN = 155;
const TAG_MAX = 182;

/**
 * Water height in the drawing. It goes through the three dots, so the water touches
 * a dot at exactly the cm written next to it.
 */
function waterY(cm: number, marks: readonly number[], points: readonly GaugePoint[]): number {
  const stops: [number, number][] = [[0, ROAD], ...marks.map((mark, i): [number, number] => [mark, points[i][1]])];
  let i = 1;
  while (i < stops.length - 1 && cm > stops[i][0]) i += 1;
  const [fromCm, fromY] = stops[i - 1];
  const [toCm, toY] = stops[i];
  return Math.max(TOP, fromY + ((cm - fromCm) / (toCm - fromCm)) * (toY - fromY));
}

/**
 * Side-view vehicle waterline gauge showing how predicted flood depth hits
 * your moto, tuk-tuk, car, or walking stride (hub -> exhaust -> seat).
 */
export const VehicleWaterGauge = memo(function VehicleWaterGauge({ depthCm, mode, onSelectMode }: VehicleWaterGaugeProps) {
  const view = useView();
  const clipId = useId();
  const { copy } = view;
  const activeMode = mode ?? view.mode ?? 0;
  const vehicle = MODE_KEYS[activeMode] ?? 'moto';
  const { marks } = VEHICLE_SPECS[vehicle];
  const names = copy.gaugeMarks[vehicle];
  const art = VEHICLE_ART[vehicle];
  const depth = Math.max(0, depthCm);
  const y = waterY(depth, marks, art.points);
  const tagY = Math.max(TAG_MIN, Math.min(TAG_MAX, y));

  const lines = art.points.map(([x, dotY, bend, flat], i) => (
    <path key={marks[i]} className="vg-guide" d={`M${x} ${dotY}H${bend}L${flat} ${ROW_Y[i]}H241`} />
  ));

  return (
    <div className="vg">
      <div className="vg-stage" role="img" aria-label={`${copy.modes[activeMode]}, ${depthCm} cm`}>
        <svg className="vg-svg" viewBox={`0 ${TOP} 358 152`} aria-hidden="true">
          <clipPath id={clipId}>
            <rect y={TOP} width="358" height={ROAD - TOP} />
          </clipPath>
          {art.topLineBehind ? lines[2] : null}
          <g transform={art.transform} fill="none" dangerouslySetInnerHTML={{ __html: art.svg }} />
          <g clipPath={`url(#${clipId})`}>
            <g className="vg-water" style={{ transform: `translateY(${y}px)`, opacity: depth > 0 ? 1 : 0 }}>
              <rect className="vg-fill" width="358" height="160" />
              <rect className="vg-surface" width="358" height="1.6" />
            </g>
          </g>
          <rect className="vg-road" y={ROAD} width="358" height="2" />
          {art.topLineBehind ? lines.slice(0, 2) : lines}
          {art.points.map(([x, dotY], i) => (
            <circle key={marks[i]} className="vg-dot" cx={x} cy={dotY} r="4.25" />
          ))}
          {marks.map((cm, i) => (
            <g key={cm} className={`vg-mark${depthCm >= cm ? ' hit' : ''}`}>
              <text x="245" y={ROW_Y[i] + 4.5}>
                {names[i]}
              </text>
              <text className="vg-cm" x="350" y={ROW_Y[i] + 4.5} textAnchor="end">
                {cm} cm
              </text>
            </g>
          ))}
          <g className="vg-tag" style={{ transform: `translateY(${tagY}px)`, opacity: depth > 0 ? 1 : 0 }}>
            <rect x="260" y="-13" width="88" height="26" rx="6" />
            <text x="304" y="5" textAnchor="middle">
              {depthCm} cm
            </text>
          </g>
        </svg>
      </div>

      {onSelectMode && (
        <div className="chips sheet-chips has-sel vg-modes" role="group" aria-label={copy.vehicle}>
          {copy.modes.map((label, idx) => (
            <button
              key={label}
              type="button"
              className="chip chip-labeled"
              aria-pressed={activeMode === idx}
              onClick={() => onSelectMode(idx)}
            >
              <Icon name={MODE_KEYS[idx]} />
              <span className="chip-lbl">{label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
