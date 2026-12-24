/**
 * AddStopPage — 新增停留點的視窗：選日期、搜尋／收藏多選、自訂，按一次 ✓ 全部加入（#1916）。
 *
 * Route: `/trip/:tripId/add-stop?day=N&tab=search|favorites|custom`
 * （由 main.tsx 的 SheetRoutes 畫在前一個畫面上方；手機是底部視窗，iPad 與桌機置中）。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import FormSheet from '../components/form/FormSheet';
import { FormCheckRow, FormGroup, FormRow } from '../components/form/FormRows';
import SearchField from '../components/shared/SearchField';
import { showToast } from '../components/shared/Toast';
import { TripSelect } from '../components/TripSelect';
import CustomStopForm from '../components/trip/CustomStopForm';
import { useCloseSheet } from '../contexts/SheetRouteContext';
import { useCustomStop } from '../hooks/useCustomStop';
import { usePoiFavorites, type PoiFavoriteRow } from '../hooks/usePoiFavorites';
import { usePoiSearch } from '../hooks/usePoiSearch';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useTripDays, useTripDestinations } from '../hooks/useTripRead';
import { typedApi, unwrap } from '../lib/api/typed';
import { createEntries, type CreateEntryBody } from '../lib/entryMutations';
import { selectDefaultCenter, type Coord } from '../lib/locationPicker';
import { regionToApiParam } from '../lib/maps/region';
import { mapGooglePrimaryTypeToPoiType, POI_TYPE_LABELS, POI_TYPE_OPTIONS, type PoiType } from '../lib/poiCategory';
import { buildPoiNote } from '../lib/poiNote';
import { recomputeFailedMessage } from '../lib/travelRecompute';
import { matchCategory, normalizeSearchResults, REGION_OPTIONS, type PoiSearchCategory, type PoiSearchTab, type RegionOption } from '../lib/poiSearchHelpers';
import type { PoiSearchResult } from '../types/poi';

interface DayRow {
  id: number;
  dayNum: number;
  date?: string | null;
  dayOfWeek?: string | null;
  timeline?: { master?: { lat?: number | null; lng?: number | null } | null }[];
}

interface Place {
  id: string | number;
  name: string;
  address?: string | null;
  category?: string | null;
}

interface PendingStop {
  name: string;
  body: () => CreateEntryBody | Promise<CreateEntryBody>;
  added: () => void;
}

const TABS: { key: PoiSearchTab; label: string }[] = [
  { key: 'search', label: '搜尋' },
  { key: 'favorites', label: '收藏' },
  { key: 'custom', label: '自訂' },
];
const CATEGORIES: { key: PoiSearchCategory; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'attraction', label: '景點' },
  { key: 'food', label: '美食' },
  { key: 'hotel', label: '住宿' },
  { key: 'shopping', label: '購物' },
];
const REGIONS = REGION_OPTIONS.map((region) => ({ value: region, label: region }));

function dayLabel({ dayNum, date, dayOfWeek }: DayRow): string {
  const [, month, day] = (date ?? '').split('-').map(Number);
  return `Day ${dayNum}${month && day ? ` · ${month}/${day}` : ''}${dayOfWeek ? `（${dayOfWeek}）` : ''}`;
}

function coordOf(place: { lat?: number | null; lng?: number | null } | null | undefined): Coord | null {
  return place?.lat != null && place.lng != null ? { lat: place.lat, lng: place.lng } : null;
}

function lastStopOf(day: DayRow | undefined): Coord | null {
  return (day?.timeline ?? []).reduce<Coord | null>((last, { master }) => coordOf(master) ?? last, null);
}

function toggled<T>(items: T[], item: T, same: (a: T, b: T) => boolean): T[] {
  return items.some((it) => same(it, item)) ? items.filter((it) => !same(it, item)) : [...items, item];
}

function Message({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="tp-add-stop-message" role="status">
      <p>{children}</p>
      {onRetry && <button type="button" className="tp-btn tp-btn-inline" onClick={onRetry}>重試</button>}
    </div>
  );
}

function CategoryChips({ value, onChange }: { value: PoiSearchCategory; onChange: (value: PoiSearchCategory) => void }) {
  return (
    <div className="tp-add-stop-chips" role="group" aria-label="分類">
      {CATEGORIES.map(({ key, label }) => (
        <button key={key} type="button" className={`tp-btn tp-btn-inline${key === value ? ' is-active' : ''}`} aria-pressed={key === value} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  );
}

function PlaceList<T extends Place>({ title, places, isSelected, onToggle, typeOf, onTypeChange }: {
  title: string;
  places: T[];
  isSelected: (place: T) => boolean;
  onToggle: (place: T) => void;
  typeOf: (place: T) => PoiType;
  onTypeChange?: (place: T, type: PoiType) => void;
}) {
  if (places.length === 0) return null;
  return (
    <FormGroup title={title}>
      {places.map((place) => {
        const checked = isSelected(place);
        const type = typeOf(place);
        return (
          <FormCheckRow
            key={place.id}
            label={place.name}
            detail={place.address}
            checked={checked}
            onChange={() => onToggle(place)}
            accessory={checked && onTypeChange
              ? <TripSelect variant="menu" ariaLabel={`${place.name}的分類`} value={type} options={POI_TYPE_OPTIONS} onChange={(next) => onTypeChange(place, next)} />
              : <span className="tp-form-line-value">{POI_TYPE_LABELS[type]}</span>}
          />
        );
      })}
    </FormGroup>
  );
}

type SearchPlace = PoiSearchResult & { id: string };
type FavoritePlace = PoiFavoriteRow & Place;
const samePlace = (a: Place, b: Place) => a.id === b.id;

export default function AddStopPage() {
  const auth = useRequireAuth();
  const { tripId } = useParams<{ tripId: string }>();
  const [params] = useSearchParams();
  const close = useCloseSheet();

  const [tab, setTab] = useState<PoiSearchTab>(() => TABS.find(({ key }) => key === params.get('tab'))?.key ?? 'search');
  const [pickedDay, setPickedDay] = useState(() => Number(params.get('day')));
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState<RegionOption>('全部地區');
  const [favoriteQuery, setFavoriteQuery] = useState('');
  const [category, setCategory] = useState<PoiSearchCategory>('all');
  const [places, setPlaces] = useState<SearchPlace[]>([]);
  const [favorites, setFavorites] = useState<FavoritePlace[]>([]);
  const [types, setTypes] = useState<Record<string, PoiType>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const custom = useCustomStop();
  const customOpened = useRef(false);
  customOpened.current ||= tab === 'custom';

  const signedIn = !!auth.user;
  const days = useTripDays<DayRow>(tripId, { all: true, enabled: signedIn });
  const destinations = useTripDestinations(tripId, signedIn);
  const { state: search, retry: retrySearch } = usePoiSearch({ query: query.trim(), region: regionToApiParam(region), limit: 20, normalise: normalizeSearchResults });
  const { state: saved, retry: retryFavorites } = usePoiFavorites(signedIn && tab === 'favorites');

  const day = days.data?.find(({ dayNum }) => dayNum === pickedDay) ?? days.data?.[0];
  const center = useMemo(
    () => selectDefaultCenter({ prevEntry: lastStopOf(day), tripDestinations: (destinations ?? []).map(coordOf) }),
    [day, destinations],
  );

  const customReady = custom.dirty && !custom.problem;
  const count = places.length + favorites.length + (customReady ? 1 : 0);
  const busy = progress !== null;

  useEffect(() => { setError(null); }, [tab]);

  const typeOf = (place: Place) => types[place.id] ?? mapGooglePrimaryTypeToPoiType(place.category);
  const forgetType = (id: string) => setTypes(({ [id]: _, ...rest }) => rest);
  const togglePlace = (place: SearchPlace) => {
    if (places.some((it) => samePlace(it, place))) forgetType(place.id);
    setPlaces(toggled(places, place, samePlace));
  };

  const details = useRef(new Map<string, { hours?: string | null; priceLevel?: string | null }>());
  const noteFor = async (place: SearchPlace) => {
    if (!details.current.has(place.place_id)) {
      try {
        details.current.set(place.place_id, unwrap(await typedApi.get('/api/places/resolve', { query: { placeId: place.place_id } })) as { hours?: string | null; priceLevel?: string | null });
      } catch { return buildPoiNote({ address: place.address }); }
    }
    const found = details.current.get(place.place_id);
    return buildPoiNote({ hoursRaw: found?.hours, priceLevel: found?.priceLevel, address: place.address });
  };

  const submit = async () => {
    if (!tripId || !day) return;
    const pending: PendingStop[] = [
      ...places.map((place) => ({
        name: place.name,
        body: async () => ({ name: place.name, note: await noteFor(place), lat: place.lat, lng: place.lng, source: 'google' as const, place_id: place.place_id, poi_type: typeOf(place) }),
        added: () => {
          setPlaces((current) => current.filter((it) => !samePlace(it, place)));
          forgetType(place.id);
        },
      })),
      ...favorites.map((favorite) => ({
        name: favorite.name,
        body: () => ({ name: favorite.name, note: favorite.address ?? undefined, lat: favorite.poiLat ?? undefined, lng: favorite.poiLng ?? undefined, source: 'favorite' as const, poi_type: typeOf(favorite) }),
        added: () => setFavorites((current) => current.filter((it) => !samePlace(it, favorite))),
      })),
      ...(customReady ? [{ name: custom.name.trim(), body: custom.toBody, added: custom.clear }] : []),
    ];
    const total = pending.length;
    let done = 0;
    setError(null);
    setProgress({ done, total });
    const { failure, recompute } = await createEntries(tripId, day.dayNum, pending.map(({ body }) => body), (index) => {
      pending[index]!.added();
      setProgress({ done: ++done, total });
    });
    void recompute.then((ok) => {
      if (!ok) showToast(recomputeFailedMessage('停留點已儲存，但車程更新失敗，重新整理後再試'), 'info', 5000);
    });
    setProgress(null);
    if (!failure) { close(); return; }
    const kept = [total > (customReady ? 1 : 0) && '選的地點', customReady && '填的內容'].filter(Boolean).join('和');
    setError(done === 0 ? `加入失敗，請稍後再試。你${kept}都還在。`
      : total - done === 1 ? `已加入 ${done} 個，「${pending[done]!.name}」沒有加入。`
        : `已加入 ${done} 個，還有 ${total - done} 個沒有加入。`);
  };

  if (!auth.user) return null;

  const results: SearchPlace[] = search.results.map((place) => ({ ...place, id: place.place_id }));
  const shown = results.filter((place) => matchCategory(place.category, category));
  const elsewhere = places.filter((place) => !shown.some((it) => samePlace(it, place)));
  const savedPlaces: FavoritePlace[] = saved.rows.map((row) => ({ ...row, name: row.poiName, address: row.poiAddress, category: row.poiType }));
  const wanted = favoriteQuery.trim().toLowerCase();
  const matched = savedPlaces.filter(({ name, address }) => `${name}\n${address ?? ''}`.toLowerCase().includes(wanted));
  const shownFavorites = matched.filter((place) => matchCategory(place.category, category));
  const isPicked = (place: SearchPlace) => places.some((it) => samePlace(it, place));
  const isPickedFavorite = (place: FavoritePlace) => favorites.some((it) => samePlace(it, place));
  const listTitle = (title: string, picked: number) => (picked ? `已選 ${picked} 個` : title);
  const setType = (place: SearchPlace, type: PoiType) => setTypes((current) => ({ ...current, [place.id]: type }));

  const customNotice = custom.dirty && (
    <div className="tp-add-stop-message" data-testid="add-stop-custom-notice">
      {custom.problem
        ? <p role="status">自訂停留點還沒填完：{custom.problem}。補完或清除後才能加入。</p>
        : tab !== 'custom' && <p role="status">自訂停留點「{custom.name.trim()}」也會一起加入。</p>}
      <div className="tp-add-stop-actions">
        {tab !== 'custom' && <button type="button" className="tp-btn tp-btn-inline" onClick={() => setTab('custom')}>{custom.problem ? '繼續填寫' : '編輯'}</button>}
        <button type="button" className="tp-btn tp-btn-inline" onClick={custom.clear}>清除自訂內容</button>
      </div>
    </div>
  );

  const searchMessage = search.status === 'loading' ? <Message>搜尋中…</Message>
    : search.status === 'error' ? <Message onRetry={retrySearch}>{search.error?.message ?? '搜尋失敗，請稍後再試'}</Message>
      : search.status === 'idle' ? <Message>輸入至少 2 個字開始搜尋，可以一次選好幾個。</Message>
        : results.length === 0 ? <Message>找不到符合的地點，可以改用「自訂」。</Message>
          : shown.length === 0 && <Message>沒有符合分類的搜尋結果</Message>;
  const favoritesMessage = saved.status === 'loading' ? <Message>載入收藏…</Message>
    : saved.status === 'error' ? <Message onRetry={retryFavorites}>載入收藏失敗，請稍後再試</Message>
      : savedPlaces.length === 0 ? <Message>還沒有收藏的地點</Message>
        : matched.length === 0 ? <Message>找不到符合的收藏</Message>
          : shownFavorites.length === 0 && <Message>沒有符合分類的收藏</Message>;

  return (
    <FormSheet
      routed
      title={count ? `新增 ${count} 個停留點` : '新增停留點'}
      testId="add-stop-page"
      onClose={close}
      dirty={count > 0 || custom.dirty}
      error={error}
      errorTestId="add-stop-error"
      onRetry={() => void submit()}
      submit={{ label: '加入', onSubmit: () => void submit(), busy, disabled: !day || count === 0 || (custom.dirty && !customReady), testId: 'add-stop-confirm' }}
    >
      {progress && <Message>正在加入第 {Math.min(progress.done + 1, progress.total)}／{progress.total} 筆…</Message>}
      {days.status === 'error' && <Message onRetry={days.retry}>日期載入失敗，請檢查網路後再試</Message>}
      {days.status === 'loading' && <Message>載入日期…</Message>}
      {days.data?.length === 0 && <Message>此行程尚無日期，請先回行程頁建立日期。</Message>}
      {day && (
        <div inert={busy}>
          <FormGroup>
            <FormRow label="加到" testId="add-stop-day" accessory={
              <TripSelect variant="value" ariaLabel="加到" value={day.dayNum} options={days.data!.map((it) => ({ value: it.dayNum, label: dayLabel(it) }))} onChange={setPickedDay} />
            } />
          </FormGroup>
          <div className="tp-segment tp-add-stop-tabs" role="radiogroup" aria-label="停留點來源">
            {TABS.map(({ key, label }) => (
              <button key={key} type="button" role="radio" aria-checked={key === tab} onClick={() => setTab(key)} data-testid={`add-stop-tab-${key}`}>{label}</button>
            ))}
          </div>
          {tab !== 'custom' && customNotice}
          {tab === 'search' && (
            <>
              <SearchField label="搜尋地點" value={query} onChange={setQuery} data-testid="add-stop-search-input" />
              <div className="tp-add-stop-filters">
                <TripSelect variant="value" ariaLabel="地區" value={region} options={REGIONS} onChange={setRegion} />
                <CategoryChips value={category} onChange={setCategory} />
              </div>
              {searchMessage}
              <PlaceList title={listTitle('搜尋結果', shown.filter(isPicked).length)} places={shown} isSelected={isPicked} onToggle={togglePlace} typeOf={typeOf} onTypeChange={setType} />
              <PlaceList title="其他已選的地點" places={elsewhere} isSelected={isPicked} onToggle={togglePlace} typeOf={typeOf} onTypeChange={setType} />
            </>
          )}
          {tab === 'favorites' && (
            <>
              <SearchField label="搜尋收藏" value={favoriteQuery} onChange={setFavoriteQuery} data-testid="add-stop-favorite-search-input" />
              <div className="tp-add-stop-filters"><CategoryChips value={category} onChange={setCategory} /></div>
              {favoritesMessage}
              <PlaceList title={listTitle('收藏的地點', shownFavorites.filter(isPickedFavorite).length)} places={shownFavorites} isSelected={isPickedFavorite} onToggle={(place) => setFavorites(toggled(favorites, place, samePlace))} typeOf={typeOf} />
            </>
          )}
          {customOpened.current && (
            <div hidden={tab !== 'custom'}>
              <CustomStopForm stop={custom} initialCenter={center} />
              {tab === 'custom' && customNotice}
            </div>
          )}
        </div>
      )}
    </FormSheet>
  );
}
