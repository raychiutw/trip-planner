/** 編輯地點資訊：這個停留點裡單一地點的分類、訂位與備註，按 ✓ 才存。 */
import { useState } from 'react';
import { FormGroup, FormRow, FormTextAreaRow, FormTextRow } from '../form/FormRows';
import { TripSelect } from '../TripSelect';
import { useStepBar, type StepPort } from '../../hooks/useStepBar';
import { updateEntryPoi } from '../../lib/entryMutations';
import { POI_TYPE_OPTIONS, type PoiType } from '../../lib/poiCategory';
import type { StopPlace } from './StopPlaces';

interface PlaceInfoStepProps extends StepPort {
  tripId: string;
  entryId: number;
  dayNum: number | null;
  place: StopPlace;
  onSaved: (change: Partial<StopPlace>) => void;
}

interface Draft {
  type?: PoiType;
  note?: string;
  reservation?: string;
}

export default function PlaceInfoStep({ tripId, entryId, dayNum, place, onSaved, ...port }: PlaceInfoStepProps) {
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const type = draft.type ?? (place.type ?? 'attraction') as PoiType;
  const note = draft.note ?? place.note ?? '';
  const reservation = draft.reservation ?? place.reservation ?? '';
  const change = {
    ...(type !== (place.type ?? 'attraction') && { type }),
    ...(note.trim() !== (place.note ?? '').trim() && { note: note.trim() }),
    ...(reservation.trim() !== (place.reservation ?? '').trim() && { reservation: reservation.trim() }),
  };
  const dirty = Object.keys(change).length > 0;
  const edit = (next: Draft) => {
    setError(null);
    setDraft((current) => ({ ...current, ...next }));
  };

  const submit = async () => {
    if (busy || !dirty) return;
    setBusy(true);
    setError(null);
    const { type: poi_type, ...text } = change;
    const saved = await updateEntryPoi<{ poiId?: number }>(tripId, entryId, dayNum, place.poiId, { ...text, ...(poi_type && { poi_type }) });
    if (saved.ok) {
      onSaved({ ...change, poiId: saved.data?.poiId ?? place.poiId });
      return;
    }
    setBusy(false);
    setError('儲存失敗，輸入內容已保留，請重試');
  };
  useStepBar(port, { disabled: !dirty, busy, dirty, error }, () => void submit());

  return (
    <div inert={busy}>
      <FormGroup>
        <FormRow label={<b>{place.name}</b>} detail={place.address} />
        <FormRow label="分類" accessory={<TripSelect variant="menu" ariaLabel="分類" value={type} options={POI_TYPE_OPTIONS} onChange={(next) => edit({ type: next })} />} />
      </FormGroup>
      <FormGroup title="訂位資訊">
        <FormTextRow label="訂位資訊" placeholder="例如 已訂 11:30，4 位" autoComplete="off" maxLength={500} value={reservation} onChange={(value) => edit({ reservation: value })} testId="place-info-reservation" />
      </FormGroup>
      <FormGroup title="備註">
        <FormTextAreaRow label="備註" placeholder="想記下的事" maxLength={1000} value={note} onChange={(value) => edit({ note: value })} testId="place-info-note" />
      </FormGroup>
    </div>
  );
}
