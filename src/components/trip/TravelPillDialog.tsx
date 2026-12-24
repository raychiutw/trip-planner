/**
 * TravelPillDialog — 兩個停留點之間的交通方式。
 *
 * 選了就存：駕車、步行、單軌、公車、地鐵、火車、高鐵由後端計算路程；「其他」要自己填名稱與分鐘。
 * 手動填的分鐘離開欄位時存，後端記成 source='manual'，之後重算不會覆寫；
 * 「恢復自動計算」送出不帶 min 的寫入，由後端重算。
 * 沒有 segmentId 時（這一段還不存在）第一次儲存會建立它。
 */
import { useCallback, useEffect, useState } from 'react';
import Icon from '../shared/Icon';
import FormSheet from '../form/FormSheet';
import { FormChoiceRow, FormGroup, FormInputRow, FormRow, FormSwitchRow, FormTextRow } from '../form/FormRows';
import { jsonData, typedApiRaw } from '../../lib/api/typed';
import { saveSegment } from '../../lib/segmentMutations';
import { useAutosave } from '../../hooks/useAutosave';
import { formatDistance, MAX_SEGMENT_MIN_CLIENT, TRAVEL_METHODS, travelMethodKey, type TravelMethod, type TravelMode } from '../../lib/travelMode';

export type { TravelMode };

export interface TravelPillDialogProps {
  tripId: string;
  /** 既有 segment → PATCH。省略 → 用 fromEntryId／toEntryId 建立。 */
  segmentId?: number;
  fromEntryId?: number;
  toEntryId?: number;
  currentMode: TravelMode;
  /** monorail／bus／metro／train／hsr／自由文字／null */
  currentSubmode?: string | null;
  currentMin?: number | null;
  /** 'manual' = 手動填寫；其餘是自動計算。 */
  currentSource?: string | null;
  /** 1 = 不需計算路程。 */
  currentNoTravel?: number | null;
  currentVersion?: number;
  distanceM?: number | null;
  fromName?: string | null;
  toName?: string | null;
  onClose: () => void;
}

interface SegmentPatchBody {
  mode: TravelMode;
  submode?: string | null;
  min?: number;
  noTravel?: boolean;
}

/** 目前存在伺服器上的（或已送出的）選擇。 */
interface Choice {
  key: string;
  otherName: string;
  /** 手動填的分鐘；自動計算是空字串。 */
  min: string;
}

const NO_TRAVEL = 'sameplace';
const FLUSH_TIMEOUT_MS = 1200;

function parseMin(input: string): number | null {
  if (!/^\d+$/.test(input.trim())) return null;
  const min = Number(input);
  return min >= 1 && min <= MAX_SEGMENT_MIN_CLIENT ? min : null;
}

export default function TravelPillDialog({
  tripId, segmentId, fromEntryId, toEntryId, currentMode, currentSubmode, currentMin, currentSource,
  currentNoTravel, currentVersion, distanceM, fromName, toName, onClose,
}: TravelPillDialogProps) {
  const [saved, setSaved] = useState<Choice>(() => {
    if (segmentId == null) return { key: '', otherName: '', min: '' };
    const key = currentNoTravel === 1 ? NO_TRAVEL : travelMethodKey(currentMode, currentSubmode);
    const manual = key === 'other' || (key !== NO_TRAVEL && currentSource === 'manual');
    return {
      key,
      otherName: key === 'other' ? currentSubmode ?? '' : '',
      min: manual && currentMin != null ? String(currentMin) : '',
    };
  });
  const [key, setKey] = useState(saved.key);
  const [otherName, setOtherName] = useState(saved.otherName);
  const [min, setMin] = useState(saved.min);
  const [manual, setManual] = useState(saved.min !== '');
  const [route, setRoute] = useState({ min: currentMin ?? null, distanceM: distanceM ?? null });
  useEffect(() => { setRoute({ min: currentMin ?? null, distanceM: distanceM ?? null }); }, [currentMin, distanceM]);

  const autosave = useAutosave<SegmentPatchBody>({
    scopeKey: `${tripId}:${segmentId ?? `${fromEntryId}-${toEntryId}`}`,
    initialVersion: currentVersion,
    debounceMs: 600,
    save: async (body, expectedVersion) => {
      const updated = await saveSegment(tripId, { segmentId, fromEntryId, toEntryId }, body, expectedVersion);
      setRoute({
        min: typeof updated.min === 'number' ? updated.min : null,
        distanceM: typeof updated.distanceM === 'number' ? updated.distanceM : null,
      });
      return updated;
    },
    onStale: async () => {
      const res = await typedApiRaw.get('/api/trips/{id}/segments', { path: { id: tripId } });
      if (!res.ok) throw new Error('讀不到最新的路程');
      const list = jsonData(res) as Array<{ id: number; version: number; fromEntryId: number; toEntryId: number }>;
      const found = segmentId != null
        ? list.find((s) => s.id === segmentId)
        : list.find((s) => s.fromEntryId === fromEntryId && s.toEntryId === toEntryId);
      if (!found) throw new Error('這一段路程已經不在了');
      return found.version;
    },
  });

  const method = TRAVEL_METHODS.find((m) => m.key === key);
  const needsMin = !!method && !method.auto;
  const parsedMin = parseMin(min);

  const send = (choice: Choice, body: SegmentPatchBody) => {
    setSaved(choice);
    autosave.patch({ submode: null, min: undefined, noTravel: undefined, ...body });
    void autosave.flush();
  };

  /** 換方式一律重算；選回已經存好的那一種時，還原它的分鐘就好。 */
  const selectMethod = (next: TravelMethod) => {
    const back = next.key === saved.key;
    setKey(next.key);
    setMin(back ? saved.min : '');
    setManual(back && saved.min !== '');
    setOtherName(back ? saved.otherName : '');
    if (!back && next.auto) send({ key: next.key, otherName: '', min: '' }, { mode: next.mode, submode: next.submode });
  };

  const selectNoTravel = () => {
    setKey(NO_TRAVEL);
    setMin('');
    setManual(false);
    send({ key: NO_TRAVEL, otherName: '', min: '' }, { mode: currentMode, noTravel: true });
  };

  const calculate = () => {
    if (!method) return;
    setManual(false);
    setMin('');
    if (saved.min !== '') send({ key, otherName: '', min: '' }, { mode: method.mode, submode: method.submode });
  };

  // 手動填的內容還沒送出：「其他」要名稱與分鐘都有；自動的方式留空表示不改。
  const uncommitted = !!method && (needsMin
    ? key !== saved.key || otherName.trim() !== saved.otherName || min.trim() !== saved.min
    : manual && min.trim() !== '' && min.trim() !== saved.min);

  const commit = (): boolean => {
    if (!uncommitted || !method) return true;
    const name = otherName.trim();
    if (parsedMin === null || (needsMin && !name)) return false;
    send(
      { key, otherName: needsMin ? name : '', min: min.trim() },
      { mode: method.mode, submode: needsMin ? name : method.submode, min: parsedMin },
    );
    return true;
  };

  const flush = async () => {
    if (!commit()) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = await Promise.race([
      autosave.flush().catch(() => false),
      new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), FLUSH_TIMEOUT_MS); }),
    ]);
    clearTimeout(timer);
    return done && !autosave.hasUnsaved();
  };

  const { cancel } = autosave;
  const close = useCallback(() => { cancel(); onClose(); }, [cancel, onClose]);

  const saving = autosave.state === 'pending' || autosave.state === 'saving';
  const failed = autosave.state === 'error' || autosave.state === 'offline';
  const settled = key === saved.key && !uncommitted && !saving && !failed;
  const distance = route.distanceM ? formatDistance(route.distanceM) : null;
  const status = (() => {
    if (key === NO_TRAVEL) return '不計算路程';
    if (failed) return '還沒有存到';
    if (saving) return '計算中…';
    if (!settled) return needsMin ? '填好名稱與分鐘後會自動儲存' : '離開欄位後會自動儲存';
    if (!key) return '選好方式後會自動計算';
    if (!route.min && !distance) return '還沒有路程資料';
    return [distance, saved.min ? '手動填寫' : '自動計算'].filter(Boolean).join(' · ');
  })();
  const minError = min.trim() !== '' && parsedMin === null ? `請填 1 到 ${MAX_SEGMENT_MIN_CLIENT} 的整數。` : null;
  const error = autosave.state === 'offline' ? '目前離線，連線後會自動儲存。'
    : autosave.state === 'error' ? `交通方式沒有存到。${autosave.error ?? ''}` : null;

  return (
    <FormSheet
      title="交通方式"
      testId="travel-pill-dialog"
      onClose={close}
      autosave={{
        get pending() { return uncommitted || autosave.hasUnsaved(); },
        flush,
        testId: 'travel-dialog-close',
      }}
      error={error}
      errorTestId="travel-error"
    >
      <FormGroup testId="travel-summary">
        <FormRow
          label={fromName && toName ? <b>{fromName} → {toName}</b> : <b>這一段路程</b>}
          detail={<span aria-live="polite">{status}</span>}
          value={settled && key !== NO_TRAVEL && route.min ? `${route.min} 分` : '—'}
        />
      </FormGroup>
      <FormGroup title="方式">
        {TRAVEL_METHODS.map((m) => (
          <FormChoiceRow
            key={m.key}
            name="travel-method"
            label={m.label}
            leading={<span className="tp-form-line-icon" aria-hidden="true"><Icon name={m.iconName} /></span>}
            checked={key === m.key}
            onSelect={() => selectMethod(m)}
            testId={`travel-method-${m.key}`}
          />
        ))}
      </FormGroup>
      {needsMin && (
        <FormGroup>
          <FormTextRow label="方式名稱" placeholder="方式名稱，例如 渡輪" maxLength={20} value={otherName} onChange={setOtherName} onBlur={commit} testId="travel-other-name" />
        </FormGroup>
      )}
      {method && (
        <FormGroup title="時間" note={minError ?? (needsMin ? '這個方式要自己填分鐘。' : manual ? '填了之後不會再自動更新。' : null)} noteTone={minError ? 'error' : undefined}>
          {!needsMin && (
            <FormSwitchRow label="手動填分鐘" checked={manual} onChange={(on) => (on ? setManual(true) : calculate())} testId="travel-manual" />
          )}
          {(needsMin || manual) && (
            <FormInputRow label="分鐘" inputMode="numeric" placeholder="例如 30" maxLength={4} value={min} onChange={setMin} onBlur={commit} testId="travel-min-input" />
          )}
          {!needsMin && manual && saved.min !== '' && (
            <FormRow label="恢復自動計算" action onPress={calculate} testId="travel-revert" />
          )}
        </FormGroup>
      )}
      <FormGroup>
        <FormChoiceRow
          name="travel-method"
          label="不需計算路程"
          detail="這一段不顯示交通時間"
          leading={<span className="tp-form-line-icon" aria-hidden="true"><Icon name="location-pin" /></span>}
          checked={key === NO_TRAVEL}
          onSelect={selectNoTravel}
          testId="travel-method-sameplace"
        />
      </FormGroup>
    </FormSheet>
  );
}
