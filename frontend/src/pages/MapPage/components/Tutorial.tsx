import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../../components/Icon';
import { useLocale } from '../ViewContext';

const PICTURES = ['know-before-you-go', 'help-your-community', 'find-a-drier-way'].map((name) => `${import.meta.env.BASE_URL}tutorial/${name}.svg`);
const LAST = PICTURES.length - 1;
/** A sideways drag longer than this turns the page. */
const SWIPE_PX = 48;

/** "How to use CHROK in 3 steps": two arrows to move, and Finish on the last step. */
export function Tutorial({ onSkip, onFinish }: { onSkip: () => void; onFinish: () => void }) {
  const { copy } = useLocale();
  const [step, setStep] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const finishRef = useRef<HTMLButtonElement>(null);
  const startX = useRef<number | null>(null);

  const go = (next: number) => setStep(Math.max(0, Math.min(LAST, next)));

  useEffect(() => nextRef.current?.focus(), []);
  /* An arrow that just switched off cannot keep the focus. */
  useEffect(() => {
    if (document.activeElement === document.body || (document.activeElement as HTMLButtonElement | null)?.disabled) {
      (step === LAST ? finishRef : nextRef).current?.focus();
    }
  }, [step]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === 'ArrowRight') go(step + 1);
    else if (event.key === 'ArrowLeft') go(step - 1);
    else if (event.key === 'Escape') onSkip();
    else if (event.key === 'Tab') {
      const items = rootRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])');
      if (!items?.length) return;
      const edge = event.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement !== edge) return;
      (event.shiftKey ? items[items.length - 1] : items[0]).focus();
    } else return;
    event.preventDefault();
  };

  const { title, body } = copy.tutSteps[step];
  return (
    <div className="tut-dim">
      <div
        className="tut"
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label={copy.setTutorial}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          startX.current = event.clientX;
        }}
        onPointerUp={(event) => {
          const moved = startX.current === null ? 0 : event.clientX - startX.current;
          startX.current = null;
          if (Math.abs(moved) > SWIPE_PX) go(step + (moved < 0 ? 1 : -1));
        }}
      >
        <header className="tut-head">
          <img src={`${import.meta.env.BASE_URL}chrok-logo.svg`} alt="CHROK" height={18} />
          <button type="button" className="tut-skip" onClick={onSkip}>
            {copy.tutSkip}
          </button>
        </header>
        <div className="tut-pics" aria-hidden="true">
          {PICTURES.map((src, i) => (
            <img key={src} src={src} alt="" draggable={false} className={i === step ? 'on' : undefined} />
          ))}
        </div>
        <div className="tut-text" aria-live="polite">
          <h1>{title}</h1>
          <p>{body}</p>
        </div>
        <div className="tut-nav">
          <button type="button" className="tut-arrow" aria-label={copy.tutPrev} disabled={step === 0} onClick={() => go(step - 1)}>
            <Icon name="back" />
          </button>
          <div className="tut-dots" role="img" aria-label={copy.tutStep(step + 1)}>
            {PICTURES.map((src, i) => (
              <i key={src} className={i === step ? 'on' : undefined} />
            ))}
          </div>
          <button type="button" className="tut-arrow" ref={nextRef} aria-label={copy.tutNext} disabled={step === LAST} onClick={() => go(step + 1)}>
            <Icon name="next" />
          </button>
        </div>
        {/* The space is kept on every step, so the arrows never move. */}
        <button type="button" ref={finishRef} className="go tut-finish" style={step === LAST ? undefined : { visibility: 'hidden' }} onClick={onFinish}>
          {copy.tutFinish}
        </button>
      </div>
    </div>
  );
}
