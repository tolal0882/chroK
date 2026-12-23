import { memo, type CSSProperties } from 'react';
import { SIM_MINUTES, SIM_STORMS_MM, type FloodSim } from '../../../lib/floodSim';
import { DEPTHS } from '../../../lib/reportedStreets';
import { useLocale } from '../ViewContext';

interface FloodSimPanelProps {
  sim: FloodSim;
  playing: boolean;
  startOpen: boolean;
  onStorm: (storm: number) => void;
  onStep: (step: number) => void;
  onPlay: () => void;
  onRetry: () => void;
}

/** Storm size and time of the flood simulation, its depth colours, and what it cannot tell. */
export const FloodSimPanel = memo(function FloodSimPanel({ sim, playing, startOpen, onStorm, onStep, onPlay, onRetry }: FloodSimPanelProps) {
  const { copy } = useLocale();
  const { storm, step } = sim.pick;
  const time = copy.simTime(SIM_MINUTES[step]);
  return (
    <details className="legend sim glass" open={startOpen}>
      <summary>
        <span>
          {copy.simTitle}
          <small>{copy.simNow(SIM_STORMS_MM[storm], time)}</small>
        </span>
      </summary>
      <div className="sim-storms" role="group" aria-label={copy.simStorm}>
        {SIM_STORMS_MM.map((mm, index) => (
          <button key={mm} type="button" aria-pressed={index === storm} onClick={() => onStorm(index)}>
            {copy.simMm(mm)}
          </button>
        ))}
      </div>
      <div className="sim-time">
        <input
          type="range"
          className="glass-range"
          min={0}
          max={SIM_MINUTES.length - 1}
          step={1}
          value={step}
          aria-label={copy.simSlider}
          aria-valuetext={time}
          style={{ '--fill': `${(step / (SIM_MINUTES.length - 1)) * 100}%` } as CSSProperties}
          onChange={(event) => onStep(Number(event.target.value))}
        />
        <button type="button" onClick={onPlay}>{playing ? copy.simPause : copy.simPlay}</button>
      </div>
      {sim.status === 'failed' && (
        <div role="alert">
          <b>{copy.simFailed}</b>
          <button type="button" className="legend-retry" onClick={onRetry}>{copy.tryAgain}</button>
        </div>
      )}
      <ul>
        {DEPTHS.filter((depth) => depth !== 'unknown').map((depth) => (
          <li key={depth}>
            <i data-depth={depth} aria-hidden="true" />
            {copy.depthWord[depth]}
          </li>
        ))}
      </ul>
      <p>{copy.simNote}</p>
    </details>
  );
});
