import { memo, useState, type CSSProperties } from 'react';
import { phnomPenhTime } from '../../../i18n';
import type { RainForecast } from '../../../lib/rainForecast';
import { useLocale } from '../ViewContext';

/** Rain for the next hours. It only shows numbers: streets, routes and travel times never read it. */
export const RainSlider = memo(function RainSlider({ forecast }: { forecast: RainForecast }) {
  const { copy, lang } = useLocale();
  const [picked, setPicked] = useState(0);
  if (forecast.status !== 'ok') {
    return (
      <section className="rain-fc">
        <h2>{copy.rainTitle}</h2>
        <p role="status">{forecast.status === 'failed' ? copy.rainFcFailed : copy.rainFcLoading}</p>
      </section>
    );
  }
  const { steps } = forecast;
  const step = steps[picked];
  const text = copy.rainFcStep(step.mm.toFixed(1), phnomPenhTime(lang, step.from), phnomPenhTime(lang, step.to));
  return (
    <section className="rain-fc">
      <h2>{copy.rainTitle}</h2>
      <p aria-live="polite">{text}</p>
      <input
        type="range"
        className="glass-range"
        min={0}
        max={steps.length - 1}
        step={1}
        value={picked}
        aria-label={copy.rainTitle}
        aria-valuetext={`${copy.rainFcSteps[picked]}, ${phnomPenhTime(lang, step.at)}. ${text}`}
        style={{ '--fill': `${(picked / (steps.length - 1)) * 100}%` } as CSSProperties}
        onChange={(event) => setPicked(Number(event.target.value))}
      />
      <div className="rain-fc-steps">
        {steps.map(({ at }, index) => (
          <button key={index} type="button" aria-pressed={index === picked} onClick={() => setPicked(index)}>
            <b>{copy.rainFcSteps[index]}</b>
            <span>{phnomPenhTime(lang, at)}</span>
          </button>
        ))}
      </div>
      <small>{copy.rainFcNote}</small>
    </section>
  );
});
