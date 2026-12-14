import { useCallback, useState } from 'react';
import { usePlacesAutocomplete } from './usePlacesAutocomplete';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import { isValidCoord } from '../lib/locationPicker';
import { mapsUnavailableMessage } from '../lib/mapsUnavailable';
import type { Coord } from '../lib/mapTypes';

const ADDRESS_UNRESOLVED = '無法取得此地址的位置。請改選其他候選，或拖曳地圖選位置。';

export function useAddressLookup(onResolved: (coord: Coord) => void, regionCode?: string) {
  const [addressError, setAddressError] = useState<string | null>(null);
  const typeahead = usePlacesAutocomplete(regionCode ? { regionCode } : undefined);
  const addressMessage = addressError ?? mapsUnavailableMessage(typeahead.error);

  const pick = useCallback(
    async (placeId: string) => {
      setAddressError(null);
      const closingToken = typeahead.pickSuggestion(placeId);
      try {
        const res = await typedApiRaw.get('/api/places/resolve', {
          query: { placeId, ...(closingToken ? { sessionToken: closingToken } : {}) },
        });
        if (!res.ok) {
          setAddressError(mapsUnavailableMessage(res.error) ?? ADDRESS_UNRESOLVED);
          return;
        }
        const data = jsonData(res) as { lat: number; lng: number };
        if (!isValidCoord({ lat: data.lat, lng: data.lng })) throw new Error('invalid coordinate');
        onResolved({ lat: data.lat, lng: data.lng });
      } catch (err) {
        setAddressError(mapsUnavailableMessage(err) ?? ADDRESS_UNRESOLVED);
      }
    },
    [typeahead, onResolved],
  );

  const setQuery = useCallback(
    (q: string) => {
      setAddressError(null);
      typeahead.setQuery(q);
    },
    [typeahead],
  );

  return { typeahead, addressMessage, pick, setQuery };
}
