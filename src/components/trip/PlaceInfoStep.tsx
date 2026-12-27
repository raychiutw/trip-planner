import { FormGroup, FormRow, FormTextAreaRow, FormTextRow } from '../form/FormRows';
import { useKeepMine } from '../shared/KeepMineModal';
import { TripSelect } from '../TripSelect';
import { usePlaceInfoForm, type PlaceList } from '../../hooks/usePlaceInfoForm';
import { useStepBar, type StepPort } from '../../hooks/useStepBar';
import { POI_TYPE_OPTIONS, type PoiType } from '../../lib/poiCategory';
import type { StopPlace } from './StopPlaces';

interface PlaceInfoStepProps extends StepPort {
  tripId: string;
  entryId: number;
  dayNum: number | null;
  place: StopPlace;
  places: PlaceList;
  onSaved: (change: Partial<StopPlace>) => void;
  onStale: () => void;
}

export default function PlaceInfoStep({ tripId, entryId, dayNum, place, places, onSaved, onStale, ...port }: PlaceInfoStepProps) {
  const { form, setField, save, busy, failure, dirty, canSave, conflictLabels } = usePlaceInfoForm({ tripId, entryId, dayNum, place, places, onSaved, onStale });
  const keepMine = useKeepMine(conflictLabels, () => void save({ keepMine: true }));
  useStepBar(port, { disabled: !canSave, busy, dirty, error: keepMine.notice ?? failure }, () => {
    if (!keepMine.askFirst()) void save();
  });

  return (
    <>
      <div inert={busy}>
        <FormGroup>
          <FormRow label={<b>{place.name}</b>} detail={place.address} />
          <FormRow label="分類" accessory={<TripSelect variant="menu" ariaLabel="分類" value={form.type as PoiType} options={POI_TYPE_OPTIONS} onChange={(next) => setField('type', next)} />} />
        </FormGroup>
        <FormGroup title="訂位資訊">
          <FormTextRow label="訂位資訊" placeholder="例如 已訂 11:30，4 位" autoComplete="off" maxLength={500} value={form.reservation} onChange={(value) => setField('reservation', value)} testId="place-info-reservation" />
        </FormGroup>
        <FormGroup title="備註">
          <FormTextAreaRow label="備註" placeholder="想記下的事" maxLength={1000} value={form.note} onChange={(value) => setField('note', value)} testId="place-info-note" />
        </FormGroup>
      </div>
      {keepMine.modal}
    </>
  );
}
