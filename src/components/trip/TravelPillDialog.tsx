/**
 * TravelPillDialog — 兩個停留點之間的交通方式，按 ✓ 才存。
 *
 * 駕車、步行、單軌、公車、地鐵、火車、高鐵由後端計算路程；「其他」要自己填名稱與分鐘。
 * 手動填的分鐘後端記成 source='manual'，之後重算不會覆寫；
 * 「恢復自動計算」送出不帶 min 的寫入，由後端重算。
 * 沒有 segmentId 時（這一段還不存在）第一次儲存會建立它。
 */
import { useRef, useState } from 'react';
import Icon from '../shared/Icon';
import ConfirmModal from '../shared/ConfirmModal';
import FormSheet from '../form/FormSheet';
import { FormChoiceRow, FormGroup, FormInputRow, FormRow, FormSwitchRow, FormTextRow } from '../form/FormRows';
import { jsonData, typedApiRaw } from '../../lib/api/typed';
import { ApiError } from '../../lib/errors';
import { EVENT } from '../../lib/events';
import { isNetworkFailure } from '../../lib/offline/readCache';
import { saveSegment, type SegmentBody } from '../../lib/segmentMutations';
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

interface SegmentState {
  mode: string;
  submode?: string | null;
  min?: number | null;
  source?: string | null;
  noTravel?: number | null;
}

interface LatestSegment extends SegmentState {
  id: number;
  version: number;
  fromEntryId: number;
  toEntryId: number;
}

interface Choice {
  key: string;
  otherName: string;
  manual: boolean;
  min: string;
}

const NO_TRAVEL = 'sameplace';
const NOTHING: Choice = { key: '', otherName: '', manual: false, min: '' };

function parseMin(input: string): number | null {
  if (!/^\d+$/.test(input.trim())) return null;
  const min = Number(input);
  return min >= 1 && min <= MAX_SEGMENT_MIN_CLIENT ? min : null;
}

function choiceOf(segment: SegmentState): Choice {
  if (segment.noTravel === 1) return { ...NOTHING, key: NO_TRAVEL };
  const key = travelMethodKey(segment.mode, segment.submode);
  const other = key === 'other';
  const manual = !other && segment.source === 'manual' && segment.min != null;
  return { key, otherName: other ? segment.submode ?? '' : '', manual, min: (other || manual) && segment.min != null ? String(segment.min) : '' };
}

function sameChoice(a: Choice, b: Choice): boolean {
  return a.key === b.key && a.manual === b.manual && a.min.trim() === b.min.trim() && a.otherName.trim() === b.otherName.trim();
}

export default function TravelPillDialog({
  tripId, segmentId, fromEntryId, toEntryId, currentMode, currentSubmode, currentMin, currentSource,
  currentNoTravel, currentVersion, distanceM, fromName, toName, onClose,
}: TravelPillDialogProps) {
  const [target] = useState({ segmentId, fromEntryId, toEntryId });
  const [saved, setSaved] = useState<Choice>(() => (segmentId == null
    ? NOTHING
    : choiceOf({ mode: currentMode, submode: currentSubmode, min: currentMin, source: currentSource, noTravel: currentNoTravel })));
  const [choice, setChoice] = useState(saved);
  const versionRef = useRef(currentVersion);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [overtaken, setOvertaken] = useState(false);
  const [confirmingKeep, setConfirmingKeep] = useState(false);

  const { key, manual, min, otherName } = choice;
  const method = TRAVEL_METHODS.find((m) => m.key === key);
  const needsMin = !!method && !method.auto;
  const parsedMin = parseMin(min);
  const dirty = !sameChoice(choice, saved);
  const complete = key === NO_TRAVEL || (!!method && (needsMin ? !!otherName.trim() && parsedMin !== null : !manual || parsedMin !== null));
  const conflict = overtaken && dirty;

  const edit = (next: Partial<Choice>) => setChoice((now) => ({ ...now, ...next }));
  const selectMethod = (next: TravelMethod) => {
    if (next.key !== key) setChoice(next.key === saved.key ? saved : { ...NOTHING, key: next.key });
  };
  const switchToAutomatic = () => edit({ manual: false, min: '' });

  const readLatest = async (): Promise<LatestSegment> => {
    const res = await typedApiRaw.get('/api/trips/{id}/segments', { path: { id: tripId } });
    const found = res.ok && (jsonData(res) as LatestSegment[]).find((s) => (target.segmentId != null
      ? s.id === target.segmentId
      : s.fromEntryId === target.fromEntryId && s.toEntryId === target.toEntryId));
    if (!found) throw new Error('讀不到最新的交通設定');
    return found;
  };

  const send = async (): Promise<boolean> => {
    const body: SegmentBody = method
      ? { mode: method.mode, submode: needsMin ? otherName.trim() : method.submode, ...((needsMin || manual) && { min: parsedMin ?? undefined }) }
      : { mode: currentMode, submode: null, noTravel: true };
    try {
      await saveSegment(tripId, target, body, versionRef.current);
      return true;
    } catch (err) {
      if (!(err instanceof ApiError && err.code === 'STALE_ENTRY')) throw err;
    }
    let latest: LatestSegment;
    try {
      latest = await readLatest();
    } catch {
      setFailure('無法載入最新交通設定。你的修改已保留，請重試。');
      return false;
    }
    versionRef.current = latest.version;
    const theirs = choiceOf(latest);
    if (sameChoice(theirs, saved)) {
      await saveSegment(tripId, target, body, latest.version);
      return true;
    }
    window.dispatchEvent(new CustomEvent(EVENT.segmentUpdated, { detail: { tripId, segmentId: latest.id } }));
    if (sameChoice(theirs, choice)) return true;
    setSaved(theirs);
    setOvertaken(true);
    return false;
  };

  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setConfirmingKeep(false);
    setOvertaken(false);
    setFailure(null);
    setSaving(true);
    try {
      if (await send()) { onClose(); return; }
    } catch (err) {
      const reason = isNetworkFailure(err) ? '目前無法連線，請檢查網路後再試。' : err instanceof Error ? err.message : '';
      setFailure(`交通方式沒有存到，輸入的內容還在。${reason}`);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const submit = () => {
    if (!dirty) onClose();
    else if (conflict) setConfirmingKeep(true);
    else void save();
  };

  const distance = key === saved.key && distanceM ? formatDistance(distanceM) : null;
  const status = (() => {
    if (key === NO_TRAVEL) return '不計算路程';
    if (!key) return '選好方式後會自動計算';
    if (needsMin || manual) {
      if (!complete) return needsMin ? '填好名稱與分鐘後就能儲存' : '填好分鐘後就能儲存';
      return [distance, '手動填寫'].filter(Boolean).join(' · ');
    }
    if (dirty) return '儲存後會自動計算';
    if (!currentMin && !distance) return '還沒有路程資料';
    return [distance, '自動計算'].filter(Boolean).join(' · ');
  })();
  const minutes = needsMin || manual ? parsedMin : key !== NO_TRAVEL && !dirty ? currentMin : null;
  const minError = min.trim() !== '' && parsedMin === null ? `請填 1 到 ${MAX_SEGMENT_MIN_CLIENT} 的整數。` : null;

  return (
    <>
      <FormSheet
        title="交通方式"
        testId="travel-pill-dialog"
        onClose={onClose}
        submit={{ label: '儲存', onSubmit: submit, disabled: dirty ? !complete : !key, busy: saving, testId: 'travel-submit' }}
        dirty={dirty}
        error={conflict ? '已載入最新交通設定。你的修改已保留；再次儲存前請確認是否覆蓋對方版本。' : failure}
        errorTestId="travel-error"
        onRetry={!conflict && dirty && complete ? submit : undefined}
      >
        <div inert={saving}>
          <FormGroup testId="travel-summary">
            <FormRow
              label={fromName && toName ? <b>{fromName} → {toName}</b> : <b>這一段路程</b>}
              detail={<span aria-live="polite">{status}</span>}
              value={minutes ? `${minutes} 分` : '—'}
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
              <FormTextRow label="方式名稱" placeholder="方式名稱，例如 渡輪" maxLength={20} value={otherName} onChange={(value) => edit({ otherName: value })} testId="travel-other-name" />
            </FormGroup>
          )}
          {method && (
            <FormGroup title="時間" note={minError ?? (needsMin ? '這個方式要自己填分鐘。' : manual ? '填了之後不會再自動更新。' : null)} noteTone={minError ? 'error' : undefined}>
              {!needsMin && (
                <FormSwitchRow label="手動填分鐘" checked={manual} onChange={(on) => (on ? edit({ manual: true }) : switchToAutomatic())} testId="travel-manual" />
              )}
              {(needsMin || manual) && (
                <FormInputRow label="分鐘" inputMode="numeric" placeholder="例如 30" maxLength={4} value={min} onChange={(value) => edit({ min: value })} testId="travel-min-input" />
              )}
              {!needsMin && manual && saved.manual && key === saved.key && (
                <FormRow label="恢復自動計算" action onPress={switchToAutomatic} testId="travel-revert" />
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
              onSelect={() => setChoice({ ...NOTHING, key: NO_TRAVEL })}
              testId="travel-method-sameplace"
            />
          </FormGroup>
        </div>
      </FormSheet>
      <ConfirmModal
        open={confirmingKeep}
        title="保留你的版本？"
        message="協作者也修改了交通設定。繼續會以你的版本覆蓋對方的版本。"
        confirmLabel="保留我的版本"
        cancelLabel="繼續編輯"
        onConfirm={() => void save()}
        onCancel={() => setConfirmingKeep(false)}
      />
    </>
  );
}
