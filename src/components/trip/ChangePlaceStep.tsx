/** 換景點與加入備選：先選一個地點，按 ✓ 才送出。 */
import { useEffect, useState } from 'react';
import { FormGroup, FormRow } from '../form/FormRows';
import { showToast } from '../shared/Toast';
import PlacePicker, { PickerMessage } from './PlacePicker';
import { useCustomStop } from '../../hooks/useCustomStop';
import { usePlacePicker } from '../../hooks/usePlacePicker';
import { useStepBar, type StepPort } from '../../hooks/useStepBar';
import { addAlternate, replaceMasterPoi } from '../../lib/entryMutations';
import type { Coord } from '../../lib/locationPicker';
import { recomputeFailedMessage } from '../../lib/travelRecompute';

export type ChangePlaceMode = 'master' | 'alternate';

export const CHANGE_PLACE_TEXT: Record<ChangePlaceMode, { title: string; submit: string; done: string }> = {
  master: { title: '換景點', submit: '換成這個地點', done: '已換景點' },
  alternate: { title: '加入備選', submit: '加入備選', done: '已加入備選' },
};

interface ChangePlaceStepProps extends StepPort {
  tripId: string;
  entryId: number;
  dayNum: number | null;
  mode: ChangePlaceMode;
  initialTab: string | null;
  /** 停留點已載入：還沒載入前不能送出。 */
  ready: boolean;
  currentName?: string;
  time: string;
  center: Coord;
  entryPoisVersion: string | null;
  /** 停留點已被別人改過：重新載入，回傳是否成功。 */
  onStale: () => Promise<boolean>;
  onDone: () => void;
}

export default function ChangePlaceStep({ tripId, entryId, dayNum, mode, initialTab, ready, currentName, time, center, entryPoisVersion, onStale, onDone, ...port }: ChangePlaceStepProps) {
  const text = CHANGE_PLACE_TEXT[mode];
  const picker = usePlacePicker({ signedIn: true, initialTab, single: true });
  const custom = useCustomStop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { tab, places: [place], favorites: [favorite] } = picker;
  useEffect(() => { setError(null); }, [tab, place, favorite]);

  const chosen = (): Record<string, unknown> | null => {
    if (tab === 'custom') {
      if (!custom.position || custom.problem) return null;
      return { name: custom.name.trim(), ...custom.position, source: 'custom', type: custom.poiType };
    }
    if (tab === 'favorites') return favorite ? { poiId: favorite.poiId } : null;
    if (!place) return null;
    const { name, lat, lng, address, category, rating, country, place_id } = place;
    return { name, lat, lng, address, category, rating, country, place_id, source: 'google', type: picker.typeOf(place) };
  };
  const body = chosen();

  const submit = async () => {
    if (busy || !ready || !body) return;
    setBusy(true);
    setError(null);
    const send = mode === 'alternate' ? addAlternate : replaceMasterPoi;
    const sent = await send(tripId, entryId, dayNum, { ...body, ...(entryPoisVersion != null && { entryPoisVersion }) });
    if (sent.ok) {
      void sent.recompute.then((ok) => {
        if (!ok) showToast(recomputeFailedMessage('停留點已儲存，但車程更新失敗，重新整理後再試'), 'info', 5000);
      });
      showToast(text.done, 'success');
      onDone();
      return;
    }
    const message = sent.code === 'DUPLICATE_POI' ? '這個地點已經在這個停留點裡了，請選別的地點。'
      : sent.status !== 409 ? `${text.title}失敗，請稍後再試。你的選擇還在。`
        : await onStale() ? '這個停留點的地點剛被更新，已重新載入。你的選擇還在，請再按一次 ✓。'
          : '這個停留點的地點剛被更新，請重新整理頁面後再試。';
    setBusy(false);
    setError(message);
  };
  useStepBar(port, { disabled: !ready || !body, busy, dirty: !!place || !!favorite || custom.dirty, error }, () => void submit());

  return (
    <div inert={busy}>
      {mode === 'master' && ready && (
        <FormGroup title="目前" testId="change-poi-current">
          <FormRow label={<b>{currentName ?? '還沒有選地點'}</b>} detail={time && `${time} · 時間不變`} />
        </FormGroup>
      )}
      <PlacePicker
        picker={picker}
        custom={custom}
        center={center}
        label="地點來源"
        testId="change-poi"
        notice={tab === 'custom' && custom.dirty && custom.problem && <PickerMessage>自訂地點還沒填完：{custom.problem}。</PickerMessage>}
      />
    </div>
  );
}
