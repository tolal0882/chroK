import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { formatDistance, whenInLanguage } from '../../../i18n';
import { distanceMeters } from '../../../lib/geometry';
import { metersToStreet, type Reports } from '../../../lib/reportedStreets';
import { fetchNearbyPlaces, searchLivePlaces, type RemotePlace } from '../../../services/apiClient';
import type { SavedKind, SavedPlaces } from '../../../lib/savedPlaces';
import { HOME, places, setCustomPin, shelters } from '../../../services/floodData';
import type { AppState, Lang, Ref, Shelter } from '../../../types';
import { useLocale } from '../ViewContext';
import { PlaceRow } from './PlaceRow';

const ALL_PLACE_AND_SHELTER_REFS: Ref[] = [
  ...places.map((_, i): Ref => ({ kind: 'p', i })).filter((ref) => ref.i > 0),
  ...shelters.map((_, i): Ref => ({ kind: 'h', i })),
];

const RECENT_REFS: Ref[] = [1, 2, 3, 4, 5, 6].map((i) => ({ kind: 'p', i }));

/** Bundled covered shelters (malls, fuel canopies, market arcades), listed without the backend. */
const SHELTER_CAT = 'shelter';
const SHELTER_REFS: Ref[] = shelters.map((_, i): Ref => ({ kind: 'h', i }));

const QUICK_CATEGORIES: { id: string; en: string; km: string }[] = [
  { id: SHELTER_CAT, en: 'Shelters', km: 'ទីជម្រក' },
  { id: 'restaurant', en: 'Restaurants', km: 'ភោជនីយដ្ឋាន' },
  { id: 'cafe', en: 'Cafes', km: 'កាហ្វេ' },
  { id: 'store', en: 'Stores', km: 'ហាងទំនិញ' },
  { id: 'market', en: 'Markets', km: 'ផ្សារ' },
  { id: 'hospital', en: 'Hospitals', km: 'មន្ទីរពេទ្យ' },
  { id: 'fuel', en: 'Fuel', km: 'សាំង' },
];

/** Streets people reported. Only for looking around: a long street is not a destination. */
const REPORTED_CAT = 'reported';

const CATEGORY_PREVIEW_SIZE = 3;

const CAT_BADGE: Record<string, string> = {
  restaurant: 'Restaurant',
  cafe: 'Cafe',
  store: 'Store',
  mall: 'Mall',
  market: 'Market',
  building: 'Building',
  hotel: 'Hotel',
  hospital: 'Hospital',
  pharmacy: 'Pharmacy',
  bank: 'Bank',
  fuel: 'Fuel',
  school: 'School',
  landmark: 'Landmark',
  office: 'Office',
};

interface PoiRowProps {
  place: RemotePlace;
  lang: Lang;
  homeRev: number;
  onSelect: (place: RemotePlace) => void;
}

const PoiRow = memo(function PoiRow({ place, lang, homeRev: _homeRev, onSelect }: PoiRowProps) {
  const distM = distanceMeters(HOME, [place.lat, place.lng]);
  const catLabel = CAT_BADGE[place.category] ?? place.category;
  const displayName = lang === 'km' && place.name_km ? place.name_km : place.name;
  return (
    <button className="row" onClick={() => onSelect(place)}>
      <span className="ic">
        <Icon name={place.category === 'fuel' ? 'fuel' : place.category === 'market' ? 'market' : place.category === 'mall' ? 'mall' : 'pin'} />
      </span>
      <span>
        <span className="t">{displayName}</span>
        <span className="m">{catLabel}{place.address ? `, ${place.address}` : ''}</span>
      </span>
      <span className="r">{formatDistance(lang, distM)}</span>
    </button>
  );
});

interface SearchResultsProps {
  open: boolean;
  wide: boolean;
  query: string;
  purpose: AppState['searchPurpose'];
  onOpen: (ref: Ref) => void;
  /** Destination search lists the saved Home and Work first, so they stay one tap away. */
  saved?: SavedPlaces;
  onOpenSaved?: (kind: SavedKind) => void;
  onAddSaved?: (kind: SavedKind) => void;
  reports: Reports;
  onOpenStreet: (index: number) => void;
}

const SAVED_KINDS: SavedKind[] = ['home', 'work'];

/** The full-screen search panel: quick category discovery, local matches, and live 7,500+ Phnom Penh POI search. */
export const SearchResults = memo(function SearchResults({ open, wide, query, purpose, onOpen, saved, onOpenSaved, onAddSaved, reports, onOpenStreet }: SearchResultsProps) {
  const view = useLocale();
  const { copy, lang, homeRev } = view;
  const needle = query.trim().toLowerCase();
  const browseDestinations = wide && purpose === 'destination';
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [nearbyHits, setNearbyHits] = useState<RemotePlace[]>([]);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [remoteHits, setRemoteHits] = useState<RemotePlace[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);

  const clock = useMemo(() => <Icon name="clock" style={{ width: 16, height: 16, color: 'var(--mute)' }} />, []);

  useEffect(() => {
    if (!open) {
      setSelectedCat(null);
      setNearbyHits([]);
    }
  }, [open]);

  useEffect(() => {
    if (!open || needle || (!selectedCat && !browseDestinations) || selectedCat === SHELTER_CAT || selectedCat === REPORTED_CAT) {
      setNearbyHits([]);
      setLoadingNearby(false);
      return;
    }
    let cancelled = false;
    const requests = selectedCat
      ? [fetchNearbyPlaces(HOME[0], HOME[1], selectedCat, 25)]
      : QUICK_CATEGORIES.filter(({ id }) => id !== SHELTER_CAT).map(({ id }) =>
          fetchNearbyPlaces(HOME[0], HOME[1], id, CATEGORY_PREVIEW_SIZE),
        );
    if (browseDestinations) setNearbyHits([]);
    setLoadingNearby(true);
    Promise.all(requests).then((results) => {
      if (cancelled) return;
      setLoadingNearby(false);
      setNearbyHits(results.flatMap((rows) => rows ?? []));
    });
    return () => {
      cancelled = true;
    };
  }, [open, needle, selectedCat, browseDestinations]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setRemoteHits([]);
      setSearchingRemote(false);
      return;
    }
    let cancelled = false;
    setSearchingRemote(true);
    const timer = window.setTimeout(() => {
      searchLivePlaces(q, 25).then((rows) => {
        if (cancelled) return;
        setSearchingRemote(false);
        setRemoteHits(rows ?? []);
      });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const handleSelectPoi = useCallback(
    (p: RemotePlace) => {
      const catLabel = CAT_BADGE[p.category] ?? p.category;
      const subLine = p.address || (p.subcategory && p.subcategory !== p.category ? `${catLabel}, ${p.subcategory}` : catLabel);
      const ref = setCustomPin([p.lat, p.lng], p.name, p.name_km || p.name, subLine);
      onOpen(ref);
    },
    [onOpen],
  );

  const localResults = useMemo(() => {
    if (!open || !needle) return [];
    return ALL_PLACE_AND_SHELTER_REFS.filter((ref) => {
      const record = view.resolve(ref);
      const kind = ref.kind === 'h' ? copy.type[(record as Shelter).ty] : '';
      return `${record.n} ${record.k} ${'sub' in record ? record.sub || '' : ''} ${kind}`.toLowerCase().includes(needle);
    });
  }, [open, needle, view, copy]);

  const filteredRemote = useMemo(() => {
    if (!open || !needle || !remoteHits.length) return [];
    const localNames = new Set(localResults.map((ref) => view.resolve(ref).n.toLowerCase()));
    return remoteHits.filter((p) => !localNames.has(p.name.toLowerCase()));
  }, [open, needle, localResults, remoteHits, view]);

  let body = null;
  if (open && !needle) {
    const activeCatMeta = QUICK_CATEGORIES.find((c) => c.id === selectedCat);
    body = (
      <>
        <div className="spanel-cats" role="group" aria-label={browseDestinations ? copy.chooseDestination : 'Phnom Penh categories'}>
          {browseDestinations && (
            <button type="button" className="spanel-cat" aria-pressed={!selectedCat} onClick={() => setSelectedCat(null)}>
              {copy.allCategories}
            </button>
          )}
          {purpose === 'place' && (
            <button
              type="button"
              className="spanel-cat"
              aria-pressed={selectedCat === REPORTED_CAT}
              onClick={() => setSelectedCat((cur) => (cur === REPORTED_CAT ? null : REPORTED_CAT))}
            >
              {copy.reportedFloods}
            </button>
          )}
          {QUICK_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className="spanel-cat"
              aria-pressed={selectedCat === c.id}
              onClick={() => setSelectedCat((cur) => (cur === c.id ? null : c.id))}
            >
              {lang === 'km' ? c.km : c.en}
            </button>
          ))}
        </div>
        {selectedCat === REPORTED_CAT ? (
          <>
            <div className="sec">{copy.lReported}</div>
            {reports.status === 'ok' ? (
              <div className="list">
                {reports.streets
                  .map((street, index) => ({ street, index, meters: metersToStreet(HOME, street) }))
                  .sort((a, b) => a.meters - b.meters)
                  .map(({ street, index, meters }) => (
                    <button key={index} type="button" className="row" onClick={() => onOpenStreet(index)}>
                      <span className="ic">
                        <Icon name="drop" />
                      </span>
                      <span>
                        <span className="t">{street.street}</span>
                        <span className="m">{copy.depthWord[street.depth]}, {whenInLanguage(lang, street.when)}</span>
                      </span>
                      <span className="r">{formatDistance(lang, meters)}</span>
                    </button>
                  ))}
              </div>
            ) : (
              <div className="sub" role="status">{reports.status === 'failed' ? copy.reportsFailed : copy.reportsLoading}</div>
            )}
          </>
        ) : selectedCat && !browseDestinations ? (
          <>
            <div className="sec">{lang === 'km' ? activeCatMeta?.km : activeCatMeta?.en}</div>
            <div className="list">
              {selectedCat === SHELTER_CAT &&
                SHELTER_REFS.map((ref) => <PlaceRow key={ref.kind + ref.i} target={ref} onOpen={onOpen} />)}
              {nearbyHits.map((p) => (
                <PoiRow key={`poi-${p.id}`} place={p} lang={lang} homeRev={homeRev} onSelect={handleSelectPoi} />
              ))}
              {!nearbyHits.length && selectedCat !== SHELTER_CAT && (
                <div className="sub" style={{ padding: '12px 0' }}>
                  {loadingNearby ? copy.calculating : copy.none}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            {purpose === 'destination' && saved && onOpenSaved && onAddSaved ? (
              <>
                <div className="sec">{copy.savedPlaces}</div>
                <div className="list">
                  {SAVED_KINDS.map((kind) => {
                    const record = saved[kind];
                    const label = kind === 'home' ? copy.placeHome : copy.placeWork;
                    return (
                      <button key={kind} type="button" className="row" onClick={() => (record ? onOpenSaved(kind) : onAddSaved(kind))}>
                        <span className="ic" aria-hidden="true">
                          <Icon name={kind === 'home' ? 'home' : 'work'} />
                        </span>
                        <span>
                          <span className="t">{record ? label : kind === 'home' ? copy.addHome : copy.addWork}</span>
                          {record ? <span className="m">{lang === 'km' && record.k ? record.k : record.n}</span> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
            <div className="sec">
              {purpose === 'destination' ? copy.chooseDestination : purpose === 'home' ? copy.chooseHome : purpose === 'work' ? copy.chooseWork : purpose === 'school' ? copy.chooseSchool : copy.recents}
            </div>
            {browseDestinations ? (
              <>
                {(activeCatMeta ? [activeCatMeta] : QUICK_CATEGORIES).map((category) => {
                  const refs = category.id === SHELTER_CAT
                    ? (selectedCat ? SHELTER_REFS : SHELTER_REFS.slice(0, CATEGORY_PREVIEW_SIZE))
                    : [];
                  const hits = nearbyHits.filter((place) => place.category === category.id);
                  if (!refs.length && !hits.length) return null;
                  return (
                    <section key={category.id} className="spanel-category">
                      <h3>{lang === 'km' ? category.km : category.en}</h3>
                      <div className="list">
                        {refs.map((ref) => <PlaceRow key={ref.i} target={ref} onOpen={onOpen} />)}
                        {hits.map((p) => (
                          <PoiRow key={p.id} place={p} lang={lang} homeRev={homeRev} onSelect={handleSelectPoi} />
                        ))}
                      </div>
                    </section>
                  );
                })}
                {loadingNearby && <div className="sub" role="status">{copy.loadingPlaces}</div>}
                {!loadingNearby && selectedCat && selectedCat !== SHELTER_CAT && !nearbyHits.length && (
                  <div className="sub">{copy.none}</div>
                )}
              </>
            ) : (
              <div className="list">
                {RECENT_REFS.map((ref) => (
                  <PlaceRow key={ref.i} target={ref} right={clock} onOpen={onOpen} />
                ))}
              </div>
            )}
          </>
        )}
      </>
    );
  } else if (open) {
    body = (
      <>
        <div className="sec">{copy.results}</div>
        <div className="list">
          {localResults.map((ref) => (
            <PlaceRow key={ref.kind + ref.i} target={ref} onOpen={onOpen} />
          ))}
          {filteredRemote.map((p) => (
            <PoiRow key={`poi-${p.id}`} place={p} lang={lang} homeRev={homeRev} onSelect={handleSelectPoi} />
          ))}
          {!localResults.length && !filteredRemote.length && (
            <div className="sub" style={{ padding: '12px 0' }}>
              {searchingRemote ? copy.calculating : copy.none}
            </div>
          )}
        </div>
      </>
    );
  }

  return (
    <div className={`spanel glass${browseDestinations ? ' spanel-destinations' : ''}`} id="spanel" hidden={!open}>
      {body}
    </div>
  );
});
