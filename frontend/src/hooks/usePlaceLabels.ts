import { useEffect, useRef, useState } from 'react';
import { placeLabelKey, readPlaceLabels, writePlaceLabels, type PlaceLabel, type PlaceLabels } from '../lib/placeLabels';
import { authRequest } from '../services/adapters/apiAuth';
import { readSession, type Session } from '../services/session';
import type { LatLng } from '../types';

const empty: PlaceLabels = {};
const indexLabels = (items: PlaceLabel[]): PlaceLabels =>
  Object.fromEntries(items.map((place) => [placeLabelKey(place.point), place]));

export function usePlaceLabels(session: Session | null) {
  const user = session?.mode === 'user' ? session : null;
  const [guestLabels, setGuestLabels] = useState(readPlaceLabels);
  const [synced, setSynced] = useState<{ session: Session; labels: PlaceLabels } | null>(null);
  const latest = useRef(0);
  const saving = useRef(false);

  useEffect(() => {
    if (!user) {
      setSynced(null);
      return;
    }
    let active = true;
    const refresh = async () => {
      if (saving.current) return;
      const revision = ++latest.current;
      const deviceLabels = Object.values(readPlaceLabels());
      const importNeeded = deviceLabels.length > 0;
      let result = importNeeded
        ? await authRequest('place-labels/import', { labels: deviceLabels })
        : await authRequest('place-labels');
      if (!active || readSession() !== user || revision !== latest.current) return;
      if (importNeeded && result.placeLabels) {
        writePlaceLabels({});
        setGuestLabels({});
      } else if (importNeeded) {
        result = await authRequest('place-labels');
      }
      if (active && readSession() === user && revision === latest.current && result.placeLabels) {
        setSynced({ session: user, labels: indexLabels(result.placeLabels) });
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, [user]);

  async function change(point: LatLng, place: PlaceLabel | null): Promise<boolean> {
    if (!user) {
      const labels = { ...guestLabels };
      const key = placeLabelKey(point);
      if (place) labels[key] = place;
      else delete labels[key];
      writePlaceLabels(labels);
      setGuestLabels(labels);
      return true;
    }
    if (saving.current || synced?.session !== user) return false;
    saving.current = true;
    ++latest.current;
    const result = place
      ? await authRequest('place-labels', place)
      : await authRequest('place-labels/remove', { point });
    saving.current = false;
    if (readSession() !== user || !result.placeLabels) return false;
    setSynced({ session: user, labels: indexLabels(result.placeLabels) });
    return true;
  }

  return { labels: user ? synced?.session === user ? synced.labels : empty : guestLabels, change };
}
