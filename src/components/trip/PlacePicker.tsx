/** 選地點：搜尋、收藏、自訂三個分頁。新增停留點、換景點與加入備選共用。 */
import { useId, useRef, type ReactNode } from 'react';
import { FormCheckRow, FormChoiceRow, FormGroup } from '../form/FormRows';
import SearchField from '../shared/SearchField';
import { TripSelect } from '../TripSelect';
import CustomStopForm from './CustomStopForm';
import type { CustomStop } from '../../hooks/useCustomStop';
import type { FavoritePlace, PickablePlace, PlacePickerState, SearchPlace } from '../../hooks/usePlacePicker';
import type { Coord } from '../../lib/locationPicker';
import { POI_TYPE_LABELS, POI_TYPE_OPTIONS, type PoiType } from '../../lib/poiCategory';
import { matchCategory, REGION_OPTIONS, type PoiSearchCategory, type PoiSearchTab } from '../../lib/poiSearchHelpers';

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

export function PickerMessage({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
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

function PlaceList<T extends PickablePlace>({ title, places, single, isSelected, onToggle, typeOf, onTypeChange }: {
  title: string;
  places: T[];
  single: boolean;
  isSelected: (place: T) => boolean;
  onToggle: (place: T) => void;
  typeOf: (place: T) => PoiType;
  onTypeChange?: (place: T, type: PoiType) => void;
}) {
  const name = useId();
  if (places.length === 0) return null;
  return (
    <FormGroup title={title}>
      {places.map((place) => {
        const checked = isSelected(place);
        const type = typeOf(place);
        if (single) return <FormChoiceRow key={place.id} name={name} label={place.name} detail={place.address} value={POI_TYPE_LABELS[type]} checked={checked} onSelect={() => onToggle(place)} />;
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

interface PlacePickerProps {
  picker: PlacePickerState;
  custom: CustomStop;
  /** 自訂分頁地圖的起點。 */
  center: Coord;
  /** 分頁按鈕組的讀屏名稱。 */
  label: string;
  /** 測試用識別字首：`${testId}-tab-search`、`${testId}-search-input`… */
  testId: string;
  /** 自訂內容的說明：自訂分頁在表單最下面，其他分頁在分頁鈕下方。 */
  notice?: ReactNode;
}

export default function PlacePicker({ picker, custom, center, label, testId, notice }: PlacePickerProps) {
  const { single, tab, setTab, search, saved, category, setCategory, places, favorites, typeOf, setType, togglePlace, toggleFavorite } = picker;
  const customOpened = useRef(false);
  customOpened.current ||= tab === 'custom';

  const results: SearchPlace[] = search.results.map((place) => ({ ...place, id: place.place_id }));
  const shown = results.filter((place) => matchCategory(place.category, category));
  const elsewhere = places.filter((place) => !shown.some((it) => it.id === place.id));
  const savedPlaces: FavoritePlace[] = saved.rows.map((row) => ({ ...row, name: row.poiName, address: row.poiAddress, category: row.poiType }));
  const wanted = picker.favoriteQuery.trim().toLowerCase();
  const matched = savedPlaces.filter(({ name, address }) => `${name}\n${address ?? ''}`.toLowerCase().includes(wanted));
  const shownFavorites = matched.filter((place) => matchCategory(place.category, category));
  const isPicked = (place: SearchPlace) => places.some((it) => it.id === place.id);
  const isPickedFavorite = (place: FavoritePlace) => favorites.some((it) => it.id === place.id);
  const listTitle = (title: string, picked: number) => (picked && !single ? `已選 ${picked} 個` : title);

  const searchMessage = search.status === 'loading' ? <PickerMessage>搜尋中…</PickerMessage>
    : search.status === 'error' ? <PickerMessage onRetry={picker.submitSearch}>{search.error?.message ?? '搜尋失敗，請稍後再試'}</PickerMessage>
      : search.status === 'idle' ? <PickerMessage>{single ? '輸入至少 2 個字，再按「搜尋」。' : '輸入至少 2 個字，再按「搜尋」。可以一次選好幾個。'}</PickerMessage>
        : search.status === 'unsent' ? (
          <div className="tp-add-stop-message">
            <button type="button" className="tp-btn tp-btn-block" onClick={picker.submitSearch} data-testid={`${testId}-search-submit`}>
              {picker.region === '全部地區' ? '' : `在「${picker.region}」`}搜尋「{picker.query.trim()}」
            </button>
          </div>
        ) : results.length === 0 ? <PickerMessage>找不到符合的地點，可以改用「自訂」。</PickerMessage>
          : shown.length === 0 && <PickerMessage>沒有符合分類的搜尋結果</PickerMessage>;
  const favoritesMessage = saved.status === 'loading' ? <PickerMessage>載入收藏…</PickerMessage>
    : saved.status === 'error' ? <PickerMessage onRetry={picker.retryFavorites}>載入收藏失敗，請稍後再試</PickerMessage>
      : savedPlaces.length === 0 ? <PickerMessage>還沒有收藏的地點</PickerMessage>
        : matched.length === 0 ? <PickerMessage>找不到符合的收藏</PickerMessage>
          : shownFavorites.length === 0 && <PickerMessage>沒有符合分類的收藏</PickerMessage>;

  return (
    <>
      <div className="tp-segment tp-add-stop-tabs" role="radiogroup" aria-label={label}>
        {TABS.map((it) => (
          <button key={it.key} type="button" role="radio" aria-checked={it.key === tab} onClick={() => setTab(it.key)} data-testid={`${testId}-tab-${it.key}`}>{it.label}</button>
        ))}
      </div>
      {tab !== 'custom' && notice}
      {tab === 'search' && (
        <>
          <SearchField label="搜尋地點" value={picker.query} onChange={picker.setQuery} onSubmit={picker.submitSearch} data-testid={`${testId}-search-input`} />
          <div className="tp-add-stop-filters">
            <TripSelect variant="value" ariaLabel="地區" value={picker.region} options={REGIONS} onChange={picker.setRegion} />
            <CategoryChips value={category} onChange={setCategory} />
          </div>
          {searchMessage}
          <PlaceList title={listTitle('搜尋結果', shown.filter(isPicked).length)} places={shown} single={single} isSelected={isPicked} onToggle={togglePlace} typeOf={typeOf} onTypeChange={setType} />
          <PlaceList title={single ? '已選的地點' : '其他已選的地點'} places={elsewhere} single={single} isSelected={isPicked} onToggle={togglePlace} typeOf={typeOf} onTypeChange={setType} />
        </>
      )}
      {tab === 'favorites' && (
        <>
          <SearchField label="搜尋收藏" value={picker.favoriteQuery} onChange={picker.setFavoriteQuery} data-testid={`${testId}-favorite-search-input`} />
          <div className="tp-add-stop-filters"><CategoryChips value={category} onChange={setCategory} /></div>
          {favoritesMessage}
          <PlaceList title={listTitle('收藏的地點', shownFavorites.filter(isPickedFavorite).length)} places={shownFavorites} single={single} isSelected={isPickedFavorite} onToggle={toggleFavorite} typeOf={typeOf} />
        </>
      )}
      {customOpened.current && (
        <div hidden={tab !== 'custom'}>
          <CustomStopForm stop={custom} initialCenter={center} placeOnly={single} />
          {tab === 'custom' && notice}
        </div>
      )}
    </>
  );
}
