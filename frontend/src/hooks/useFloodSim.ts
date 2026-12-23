import { useCallback, useEffect, useMemo, useState } from 'react';
import { SIM_MINUTES, simUrl, type FloodSim, type SimPick, type SimStatus } from '../lib/floodSim';

const PLAY_MS = 900;

const loaded = new Map<string, Promise<void>>();

/** Loads a picture once. A failed one is tried again the next time. */
function loadPicture(url: string): Promise<void> {
  let job = loaded.get(url);
  if (!job) {
    job = new Promise<void>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(url));
      image.src = url;
    });
    loaded.set(url, job);
    job.catch(() => loaded.delete(url));
  }
  return job;
}

/** The picked storm and time of the flood simulation. Nothing loads while the layer is off. */
export function useFloodSim(on: boolean) {
  const [pick, setPick] = useState<SimPick>({ storm: 1, step: 0 });
  const [playing, setPlaying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; status: SimStatus } | null>(null);
  const url = simUrl(pick);
  const status: SimStatus = result?.url === url ? result.status : 'loading';

  useEffect(() => {
    if (!on) {
      setPlaying(false);
      return undefined;
    }
    let live = true;
    loadPicture(url).then(
      () => live && setResult({ url, status: 'ok' }),
      () => {
        if (!live) return;
        setResult({ url, status: 'failed' });
        setPlaying(false);
      },
    );
    return () => {
      live = false;
    };
  }, [on, url, attempt]);

  /* Play waits for each picture, and stops at the last one. */
  useEffect(() => {
    if (!playing || status !== 'ok') return undefined;
    const timer = window.setTimeout(() => {
      if (pick.step < SIM_MINUTES.length - 1) setPick({ ...pick, step: pick.step + 1 });
      if (pick.step >= SIM_MINUTES.length - 2) setPlaying(false);
    }, PLAY_MS);
    return () => window.clearTimeout(timer);
  }, [playing, status, pick]);

  const setStorm = useCallback((storm: number) => setPick((now) => ({ ...now, storm })), []);
  const setStep = useCallback((step: number) => {
    setPlaying(false);
    setPick((now) => ({ ...now, step }));
  }, []);
  const togglePlay = useCallback(() => {
    setPick((now) => (!playing && now.step === SIM_MINUTES.length - 1 ? { ...now, step: 0 } : now));
    setPlaying(!playing);
  }, [playing]);
  const retry = useCallback(() => {
    setResult(null);
    setAttempt((n) => n + 1);
  }, []);

  const sim = useMemo<FloodSim>(() => ({ status, pick, url: status === 'ok' ? url : null }), [status, pick, url]);
  return { sim, playing, setStorm, setStep, togglePlay, retry };
}
