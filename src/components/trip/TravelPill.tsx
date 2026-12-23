/**
 * TravelPill — Section 4.6 (terracotta-ui-parity-polish) + v2.24.0 tap-switch.
 *
 * 顯示兩 entry 之間的移動方式 + 時間 + 交通說明。對應 mockup section 13。
 * Layout: 圓形 icon (依 type) · N min，交通說明 (optional) 接在膠囊後面
 *
 * Travel data 來自 entry.travel = { type, desc, min }，semantic 上是「從上一個
 * entry 到本 entry」的 leg。所以本 component 渲染在 RailRow N 與 N+1 中間，
 * 但取的是 entry N+1 的 travel data。
 *
 * v2.24.0 tap-switch（Phase γ.0）：當 caller 提供 `segment + tripId` props 時，
 * pill 變 button、tap 開 TravelPillDialog 切換 mode（driving/walking/transit）。
 * 後者透過 PATCH /api/trips/:id/segments/:sid 寫入。
 *
 * v2.30.0：mode_source DROPPED — 不再有「上鎖」概念。
 *   - 切 transit → 用 user 手填 min（source='manual'）
 *   - 切回 driving / walking → backend 一律打 Google Routes 重算
 *
 * Backwards compat：未提供 segment props → 沿用 v2.23 唯讀渲染。
 */
import { Fragment, useState } from 'react';
import Icon from '../shared/Icon';
import TravelPillDialog, { type TravelMode } from './TravelPillDialog';
import { TRAVEL_MODE_LABEL, travelMethodIcon, travelMethodLabel } from '../../lib/travelMode';

const SCOPED_STYLES = `
.tp-travel-pill-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  /* v2.30.12: time col 移除後 dot 中心 110→56px desktop / mobile 媒體查詢 → 44px */
  margin: 6px 0 6px 56px;
  flex-wrap: wrap;
  /* #1571：手機寬時整顆膠囊不超出右緣（扣掉左邊的 margin） */
  max-width: calc(100% - 56px);
}
.tp-travel-pill {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 5px 14px;
  border-radius: var(--radius-full);
  /* 柔褐三色：交通 = sage 描邊式（透明底 + sage 邊 + sage 字，2026-06）*/
  background: transparent;
  border: 1.5px solid var(--color-accent-2);
  color: var(--color-accent-2-deep);
  font-size: var(--font-size-footnote);
  width: fit-content;
  font-variant-numeric: tabular-nums;
  max-width: 100%;
  min-width: 0;
}
.tp-travel-pill.is-interactive {
  cursor: pointer;
  border: 1.5px solid var(--color-accent-2); /* sage 描邊（取代填滿）*/
  color: var(--color-accent-2-deep);
  font: inherit; font-size: var(--font-size-footnote);
  transition: background 120ms;
}
.tp-travel-pill.is-interactive:hover { background: var(--color-accent-2-subtle); }
.tp-travel-pill.is-interactive:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
  box-shadow: 0 0 0 2px var(--color-background);
}
.tp-travel-pill-icon {
  /* 柔褐三色：交通 sage（描邊式用較深 sage 維持對比，2026-06）*/
  color: var(--color-accent-2-deep);
  display: inline-flex; align-items: center;
  flex-shrink: 0;
}
.tp-travel-pill-icon .svg-icon { width: 14px; height: 14px; }
.tp-travel-pill-meta {
  display: inline-flex; align-items: baseline; gap: 6px;
  white-space: nowrap;
  min-width: 0;
}
/* v2.55.45 方式 label 與 min 同樣式（單軌/地鐵/火車/高鐵共用 train icon → 文字 label 區分）。 */
.tp-travel-pill-min, .tp-travel-pill-method { font-weight: 700; color: var(--color-accent-2-deep); }
.tp-travel-pill-sep { color: var(--color-muted); opacity: 0.5; }
.tp-travel-pill-desc {
  color: var(--color-muted);
  font-size: var(--font-size-footnote);
  min-width: 0; max-width: 100%;
  overflow-wrap: anywhere;
}
.tp-travel-pill-affordance {
  color: var(--color-muted); opacity: 0.6;
  font-size: var(--font-size-eyebrow); line-height: 1;
  margin-left: 2px;
}
/* 車程重算中 status chip — 中性柔 sage 底（移動色系），非警示；self-healing 自動補算，無手動鈕 */
.tp-travel-pill-stale {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 2px 8px;
  border-radius: var(--radius-full);
  /* G10：加 1px 描邊（--color-border-control 本身 light/dark 雙態），與旁邊
   * .tp-travel-pill(sage 描邊)/.tp-travel-sameplace(line-strong 描邊)存在感一致；
   * 修 dark 底上 stale chip 淡字疊淡底可讀性不足。 */
  border: 1px solid var(--color-border-control);
  background: var(--color-accent-2-subtle);
  color: var(--color-muted);
  font-size: var(--font-size-caption);
  font-weight: 600;
}
/* v2.55.48 同一地點/免交通 marker — 中性描邊膠囊：形狀對齊交通膠囊（.tp-travel-pill 同
   radius-full + padding），tone 用中性 line-strong 邊 + muted 字（刻意不用 sage：sage=有
   移動、免交通要 recede），亦對齊 TravelPillDialog 同一地點選項的中性態 → timeline↔對話
   框↔編輯頁三面一致。字級 caption（比交通膠囊 footnote 略小）維持 recede。 */
.tp-travel-sameplace {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 14px;
  border-radius: var(--radius-full);
  background: transparent; border: 1.5px solid var(--color-line-strong);
  color: var(--color-muted);
  font: inherit; font-size: var(--font-size-caption);
  font-weight: 600; letter-spacing: 0.02em;
}
.tp-travel-sameplace .svg-icon { width: 13px; height: 13px; opacity: 0.7; }
.tp-travel-sameplace.is-interactive { cursor: pointer; transition: background 120ms, color 120ms; }
.tp-travel-sameplace.is-interactive:hover { background: var(--color-hover); color: var(--color-foreground); }
.tp-travel-sameplace.is-interactive:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
@media (max-width: 760px) {
  /* v2.30.12: mobile dot 中心 56→44px (page padding 16 + grip 20 + gap 8 + dot/2 12 — 對齊 .tp-rail-detail mobile margin-left). */
  .tp-travel-pill-wrap { margin: 6px 0 6px 44px; max-width: calc(100% - 44px); }
  .tp-travel-pill {
    padding: 4px 12px;
    gap: 8px;
    font-size: var(--font-size-caption);
  }
  .tp-travel-pill-desc { font-size: var(--font-size-caption); }
}
`;

const TYPE_ICON_MAP: Record<string, string> = {
  car: 'car',
  drive: 'car',
  driving: 'car',
  walk: 'walking',
  walking: 'walking',
  train: 'train',
  metro: 'train',
  subway: 'train',
  bus: 'bus',
  transit: 'bus',
  ferry: 'plane',
  flight: 'plane',
  plane: 'plane',
};

// v2.31.64 a11y zh-TW：aria-label 給 screen reader 念中文，不要 raw enum
// v2.33.28: 3 個 canonical (driving/walking/transit) 從 lib/travelMode 引入，避免本地重複定義；
// 額外 alias (car/drive/walk/train/bus/...) 是 backend raw entry.travel.type 的 legacy 值。
const MODE_LABEL: Record<string, string> = {
  ...TRAVEL_MODE_LABEL,
  car: '開車', drive: '開車',
  walk: '步行',
  train: '火車', metro: '捷運', subway: '捷運',
  bus: '公車',
  ferry: '渡輪',
  flight: '飛機', plane: '飛機',
};

export interface TravelPillSegment {
  id: number;
  mode: TravelMode;
  /** v2.55.45 交通方式細分（monorail/bus/metro/train/hsr/自由文字/null）。driving/walking 恆 null。 */
  submode: string | null;
  /** v2.55.45 'manual' = 手填/手動覆寫鎖定；google/haversine = 自動算。picker 判斷是否顯示 🔒/恢復鈕。 */
  source: string | null;
  /** segment.min（driving/walking 是 Google Routes 算的；transit 是 user 手填值）*/
  min: number | null;
  /** segment.distance_m（Google Routes 回傳；transit 因不打 API 為 null）*/
  distanceM: number | null;
  /**
   * v2.29.1 stale 偵測：null = 還沒被 Google Routes 算過（master swap 後 backend
   * 會 `UPDATE trip_segments SET computed_at = NULL`，等用戶觸發 recompute）。
   * 數字 = 算過的 epoch ms。
   */
  computedAt: number | null;
  /** v2.55.46: 1 = 同一地點/免交通 → 收合成「同一地點」marker 取代 pill。 */
  noTravel: number | null;
  description?: string | null;
}

export interface TravelPillProps {
  /** v2.23 legacy fields — 從 trip_entries.travel_* dual-write 來 */
  type?: string | null;
  desc?: string | null;
  min?: number | null;
  distanceM?: number | null;
  /**
   * v2.24.0：當提供 segment + tripId 時，pill 變 interactive button，tap 開
   * TravelPillDialog 切換 mode。Phase γ.0 預設 undefined（TimelineRail 接線
   * 在 γ.1 PR）。
   */
  segment?: TravelPillSegment;
  /**
   * 2026-07-06 車程重算缺口：pair 完全沒有 segment row（刪除/搬日後的新
   * adjacency、缺座標 pair）。視同 stale — 顯示 status chip，但不 render
   * interactive pill 本體（無 segment.id 可開 TravelPillDialog）。缺座標子集
   * 見 missingCoords。
   */
  missing?: boolean;
  /**
   * missing 的子集：pair 缺 segment row 且至少一端無座標 → self-healing 排除
   * （TimelineRail gaps 條件）、無法自動補算。true 時 chip 顯「缺座標」誠實訊息，
   * 而非假稱「重新計算中」（否則 stuck-on-coords pair 永久誤導；adversarial P1）。
   */
  missingCoords?: boolean;
  /**
   * 重算已終端停滯：唯讀 viewer（403 → auto 全停）或持續 API 失敗（本 scope 不再
   * 重試）。true 時 chip 由樂觀「車程重新計算中」改顯誠實「車程待更新」——不對不會
   * 自己好的 pair 假稱系統正在算（否則 viewer / 持續失敗永久誤導）。TimelineRail
   * 由 getAutoRecomputeStatus 判斷傳入。
   */
  recomputeStalled?: boolean;
  tripId?: string;
  /**
   * v2.55.46:「同一地點」訊號，來自 day payload 的 travel.sameplace（mapDay）。與 segment.noTravel
   * 並存的原因是 fetch-ordering：TimelineRail 的 day payload 常先到、useTripSegments hook 尚未 settle
   * → 這段窗口用 sameplace prop 就能收合，不會先閃一下壞掉的 pill。任一為真 → 收合成「同一地點」。
   * （列印/分享面不經 TravelPill，走 tripPrintData.formatTravelLine。）
   */
  sameplace?: boolean;
  /** 顯示在 dialog title 旁的 from→to entry 名稱（optional） */
  fromName?: string | null;
  toName?: string | null;
  /**
   * 2026-07：該 pair 的 from/to entry id。pair 無 segment row（missing，如跨國航班算不出）
   * 時，供 dialog 走 POST /segments 建立段（含「不需計算路程」），放開卡在「車程計算中」
   * 無法修改的 missing 段。
   */
  fromEntryId?: number | null;
  toEntryId?: number | null;
}

/**
 * Format distance in meters → human label.
 *  ≥10 km → "X km"（整數，整 km 不帶小數）
 *  ≥1 km → "X.X km"（短距離保留 1 位小數區分 1.5 vs 2.0）
 *  <1 km → "Y00 m"（rounded to 50m）
 * 對應 mockup .tp-detail-travel:6258 顯示風格："4.2 km" / "30 km" / "5.4 km"。
 */
function formatDistance(m: number): string {
  if (m >= 10000) return `${Math.round(m / 1000)} km`;
  if (m >= 1000) {
    const km = m / 1000;
    const display = Number.isInteger(km) ? String(km) : km.toFixed(1).replace(/\.0$/, '');
    return `${display} km`;
  }
  const rounded = Math.round(m / 50) * 50;
  return `${rounded} m`;
}

export default function TravelPill({
  type,
  desc,
  min,
  distanceM,
  segment,
  missing,
  missingCoords,
  recomputeStalled,
  tripId,
  sameplace,
  fromName,
  toName,
  fromEntryId,
  toEntryId,
}: TravelPillProps) {
  const [dialogOpen, setDialogOpen] = useState(false);

  // 2026-07：pair 真正 missing（segmentsReady 後仍無 row 且無 legacy travel）+ 兩端 entry id
  // + tripId 齊 → 可 POST 建立段（含「不需計算路程」），放開卡在「車程計算中」無從修改的 missing
  // 段。gate 用 `missing` 而非單純 `!segment`：legacy `prev.travel` fallback（segments 尚未
  // 載入的過渡窗口）雖 segment 未到但實際有段，維持唯讀不誤開 create（v2.31.8 loading-state 語意）。
  const canCreate = missing === true && !segment && fromEntryId != null && toEntryId != null && !!tripId;

  // v2.55.46: 免交通 dialog（互動 timeline 用 segment.noTravel，唯讀面用 sameplace prop）。
  // segment 存在 → PATCH；missing 但可建立 → create 模式（Dialog 無 segmentId 走 POST）。
  const dialogEl = dialogOpen && tripId && (segment || canCreate) ? (
    <TravelPillDialog
      tripId={tripId}
      segmentId={segment?.id}
      fromEntryId={fromEntryId ?? undefined}
      toEntryId={toEntryId ?? undefined}
      currentMode={segment?.mode ?? 'driving'}
      currentSubmode={segment?.submode}
      currentMin={segment?.min}
      currentSource={segment?.source}
      currentNoTravel={segment?.noTravel}
      distanceM={segment?.distanceM}
      fromName={fromName}
      toName={toName}
      onClose={() => setDialogOpen(false)}
    />
  ) : null;

  const travelDesc = (segment ? segment.description : desc)?.trim();
  const descEl = travelDesc ? (
    <span className="tp-travel-pill-desc" data-testid="travel-desc">{travelDesc}</span>
  ) : null;

  // 同一地點/免交通 → 收合成 muted marker（取代 pill、跳過 stale/空值邏輯）。
  // 互動（segment+tripId）→ button 開 dialog 改回交通方式；否則靜態渲染。
  if (segment?.noTravel === 1 || sameplace === true) {
    const spInteractive = !!segment && !!tripId;
    const spInner = (
      <>
        <Icon name="location-pin" />
        <span>不需計算路程</span>
      </>
    );
    return (
      <>
        <style>{SCOPED_STYLES}</style>
        <span className="tp-travel-pill-wrap">
          {spInteractive ? (
            <button
              type="button"
              className="tp-travel-sameplace is-interactive"
              onClick={() => setDialogOpen(true)}
              aria-label="不需計算路程（點擊變更）"
              data-testid="travel-sameplace"
            >
              {spInner}
            </button>
          ) : (
            <span className="tp-travel-sameplace" data-testid="travel-sameplace">{spInner}</span>
          )}
          {descEl}
        </span>
        {dialogEl}
      </>
    );
  }

  // v2.29.1 stale 偵測：純看 segment.computedAt — backend mark stale 時設 NULL，
  // self-healing recompute 完成後寫回 epoch ms。stale 時不顯示舊 min/distance，只渲染
  // status chip：可自動補算者（computedAt=NULL、或有座標的 missing pair）→「車程重新
  // 計算中」（TimelineRail render 時自動觸發 requestTravelRecompute → helper dispatch
  // segmentUpdated → useTripSegments refetch → pill 自動消失，無需手動鈕）；missingCoords
  // （缺座標、self-healing 排除）→「缺座標」誠實訊息，不假稱計算中。2026-07-06：missing
  // （pair 無 row）視同 stale。
  // #1436：手動段（匯入／手填）有車程值就是 SoT；recompute 本來就跳過 manual，不排除會永遠 stale。
  const manualWithValue = segment?.source === 'manual' && (segment.min != null || segment.distanceM != null);
  const isStale = missing === true || (segment != null && segment.computedAt == null && !manualWithValue);

  // 若 segment 提供，優先用 segment.mode/min/distanceM 顯示（v2.24.0 SoT）
  const effectiveType = segment?.mode ?? type ?? null;
  const effectiveMin = isStale ? null : (segment?.min ?? min ?? null);
  const effectiveDist = isStale ? null : (segment?.distanceM ?? distanceM ?? null);

  const hasMin = typeof effectiveMin === 'number' && effectiveMin > 0;
  const hasDist = typeof effectiveDist === 'number' && effectiveDist > 0;
  // Stale render path：即使沒有 min/dist 也要露出 ⚠ chip 讓 user 觸發 recompute。
  if (!hasMin && !hasDist && !travelDesc && !isStale) return null;

  // v2.55.45: segment 有 submode → 方式細分決定 icon（單軌/地鐵/火車/高鐵→train、公車→bus）；
  // legacy（無 segment）走 entry.travel.type alias map。
  const iconName = segment
    ? travelMethodIcon(segment.mode, segment.submode)
    : (TYPE_ICON_MAP[(effectiveType ?? '').toLowerCase()] ?? 'car');
  // a11y：segment 一律用方式全名（含 driving/walking）；legacy 用 MODE_LABEL alias。
  const a11yMethod = segment
    ? travelMethodLabel(segment.mode, segment.submode)
    : (MODE_LABEL[(effectiveType ?? '').toLowerCase()] ?? effectiveType ?? '');
  // transit 才在 pill 顯示方式 label（train-family 同 icon 需文字區分；driving/walking icon 已足夠）。
  const methodLabel = segment && segment.mode === 'transit' && segment.submode ? a11yMethod : null;
  const isInteractive = !!tripId && (!!segment || canCreate);
  // 顯示片段的單一來源：畫面（inner）與 aria-label 的可見文字都由它組，改順序只改這裡。
  // WCAG 2.5.3：互動膠囊的 accessible name 以可見文字開頭，再補方式與動作說明。
  const parts = [
    methodLabel && { key: 'method', cls: 'tp-travel-pill-method', text: methodLabel },
    hasMin && { key: 'min', cls: 'tp-travel-pill-min', text: `${effectiveMin} min` },
    hasDist && { key: 'dist', cls: 'tp-travel-pill-min', text: formatDistance(effectiveDist!) },
  ].filter(Boolean) as { key: string; cls: string; text: string }[];
  const visibleText = parts.map((p) => p.text).join(' · ');

  // Pill 內部內容 — 必須只含 non-interactive elements（pill 本身可能 wrap 成 <button>，
  // 內部不可再有 <button>/<a>，否則 HTML5 違規 + a11y 破）。Stale ⚠ chip 含 recompute
  // button，因此渲染成 pill 旁的 sibling，不放進 inner。
  const inner = (
    <>
      <span className="tp-travel-pill-icon" aria-hidden="true">
        <Icon name={iconName} />
      </span>
      <span className="tp-travel-pill-meta">
        {/* v2.55.45 方式 label（transit 細分）→ mockup .tp-detail-travel:6254-6258 順序：min → sep → distance。 */}
        {parts.map((p, i) => (
          <Fragment key={p.key}>
            {i > 0 && <span className="tp-travel-pill-sep">·</span>}
            <span className={p.cls}>{p.text}</span>
          </Fragment>
        ))}
      </span>
      {isInteractive && (
        <span className="tp-travel-pill-affordance" aria-hidden="true">▾</span>
      )}
    </>
  );

  // stale chip 文案三態（優先序 missingCoords > recomputeStalled > active）：
  //   缺座標   → 無法算，需 user 補座標
  //   停滯     → 唯讀 viewer / 持續失敗，不會自己好 → 誠實「待更新」不假稱計算中
  //   進行中   → 樂觀「重新計算中」（self-healing 自動補算 + refetch 後 chip 自消）
  const staleText = missingCoords ? '缺座標，無法計算車程'
    : recomputeStalled ? '車程待更新'
      : '車程重新計算中';
  const staleAria = missingCoords ? '缺少景點座標，無法計算車程'
    : recomputeStalled ? '車程待更新'
      : '車程重新計算中，系統自動更新';
  const staleChip = isStale ? (
    <span
      className="tp-travel-pill-stale"
      aria-label={staleAria}
      data-testid="travel-pill-stale"
    >
      {staleText}
    </span>
  ) : null;

  return (
    <>
      <style>{SCOPED_STYLES}</style>
      <span className="tp-travel-pill-wrap">
        {isInteractive ? (
          <button
            type="button"
            className="tp-travel-pill is-interactive"
            onClick={() => setDialogOpen(true)}
            aria-label={`${visibleText ? `${visibleText}，` : ''}交通方式 ${a11yMethod}，點擊變更`}
            data-testid="travel-pill"
          >
            {inner}
          </button>
        ) : (
          <div className="tp-travel-pill" role="presentation" data-testid="travel-pill">
            {inner}
          </div>
        )}
        {staleChip}
        {descEl}
      </span>
      {dialogEl}
    </>
  );
}
