import { useState } from 'react';
import { usePoiFavorites, type PoiFavoriteRow } from './usePoiFavorites';
import { usePoiSearch } from './usePoiSearch';
import { regionToApiParam } from '../lib/maps/region';
import { mapGooglePrimaryTypeToPoiType, type PoiType } from '../lib/poiCategory';
import { normalizeSearchResults, type PoiSearchCategory, type PoiSearchTab, type RegionOption } from '../lib/poiSearchHelpers';
import type { PoiSearchResult } from '../types/poi';

export interface PickablePlace {
  id: string | number;
  name: string;
  address?: string | null;
  category?: string | null;
}
export type SearchPlace = PoiSearchResult & { id: string };
export type FavoritePlace = PoiFavoriteRow & PickablePlace;

const without = <T extends PickablePlace>(places: T[], place: T) => places.filter((it) => it.id !== place.id);
const toggled = <T extends PickablePlace>(places: T[], place: T) => (places.some((it) => it.id === place.id) ? without(places, place) : [...places, place]);

/** 選地點：搜尋與收藏的查詢條件和選擇。single 時整個畫面只能選一個。 */
export function usePlacePicker({ signedIn, initialTab, single = false }: { signedIn: boolean; initialTab: string | null; single?: boolean }) {
  const [tab, setTab] = useState<PoiSearchTab>(initialTab === 'favorites' || initialTab === 'custom' ? initialTab : 'search');
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState<RegionOption>('全部地區');
  const [favoriteQuery, setFavoriteQuery] = useState('');
  const [category, setCategory] = useState<PoiSearchCategory>('all');
  const [places, setPlaces] = useState<SearchPlace[]>([]);
  const [favorites, setFavorites] = useState<FavoritePlace[]>([]);
  const [types, setTypes] = useState<Record<string, PoiType>>({});
  const { state: search, retry: retrySearch } = usePoiSearch({ query: query.trim(), region: regionToApiParam(region), limit: 20, normalise: normalizeSearchResults });
  const { state: saved, retry: retryFavorites } = usePoiFavorites(signedIn && tab === 'favorites');

  const removePlace = (place: SearchPlace) => {
    setPlaces((current) => without(current, place));
    setTypes(({ [place.id]: _, ...rest }) => rest);
  };
  return {
    single, tab, setTab, query, setQuery, region, setRegion, favoriteQuery, setFavoriteQuery, category, setCategory,
    search, retrySearch, saved, retryFavorites,
    places,
    favorites,
    typeOf: (place: PickablePlace) => types[place.id] ?? mapGooglePrimaryTypeToPoiType(place.category),
    setType: (place: SearchPlace, type: PoiType) => setTypes((current) => ({ ...current, [place.id]: type })),
    removePlace,
    removeFavorite: (favorite: FavoritePlace) => setFavorites((current) => without(current, favorite)),
    togglePlace: (place: SearchPlace) => {
      if (single) {
        setPlaces([place]);
        setFavorites([]);
      } else if (places.some((it) => it.id === place.id)) removePlace(place);
      else setPlaces([...places, place]);
    },
    toggleFavorite: (favorite: FavoritePlace) => {
      if (single) setPlaces([]);
      setFavorites(single ? [favorite] : toggled(favorites, favorite));
    },
  };
}

export type PlacePickerState = ReturnType<typeof usePlacePicker>;
