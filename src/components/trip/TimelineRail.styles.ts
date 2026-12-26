/**
 * TimelineRail 家族的 scoped styles（#1262 拆檔）—— 依所屬元件分段命名，
 * 由 TimelineRail 一次注入（<style>），避免每列 RailRow / EntryTimeChip 各塞一個 style tag。
 */
export const RAIL_ROW_STYLES = `
.tp-rail-detail {
  padding: 4px 16px 16px;
  display: flex; flex-direction: column; align-items: stretch; gap: 14px;
  /* 展開時從 0 高長開；不支援 interpolate-size 的瀏覽器退回下面的 fade。收合直接 unmount。 */
  interpolate-size: allow-keywords;
  height: auto;
  overflow: hidden;
  transition:
    height 320ms var(--transition-timing-function-apple, ease-out),
    padding 320ms var(--transition-timing-function-apple, ease-out),
    opacity 240ms ease-out;
  animation: tp-rail-detail-in 160ms var(--transition-timing-function-apple, ease-out);
}
.tp-rail-detail[hidden] { display: none; }
@starting-style {
  .tp-rail-detail {
    height: 0;
    padding-top: 0; padding-bottom: 0;
    opacity: 0;
  }
}
@supports (interpolate-size: allow-keywords) {
  .tp-rail-detail { animation: none; }
}
@media (prefers-reduced-motion: reduce) {
  .tp-rail-detail { transition: none; animation: none; }
}
@keyframes tp-rail-detail-in {
  from { opacity: 0; transform: translateY(-4px); }
  to   { opacity: 1; transform: translateY(0); }
}
.tp-rail-detail-section { display: flex; flex-direction: column; gap: 6px; }
.tp-rail-detail-label {
  display: block; margin: 0;
  font-size: var(--font-size-footnote); font-weight: 600; line-height: 1.4;
  color: var(--color-muted);
}
.tp-rail-detail-desc {
  margin: 0;
  font-size: var(--font-size-callout); line-height: 1.55;
  color: var(--color-foreground);
  overflow-wrap: anywhere;
}
.tp-rail-detail-desc p, .tp-rail-detail-desc ul, .tp-rail-detail-desc ol { margin-block: 0; }
.tp-rail-detail-desc > * + * { margin-top: 6px; }
.tp-rail-detail-desc.is-secondary, .tp-rail-detail-facts {
  margin: 0;
  font-size: var(--font-size-subheadline); line-height: 1.5;
  color: var(--color-muted);
  font-variant-numeric: tabular-nums;
}

.tp-rail-note-value {
  padding: 10px 14px;
  min-height: var(--spacing-tap-min);
  background: var(--color-tertiary);
  border-radius: 14px;
  font-size: var(--font-size-callout); line-height: 1.55;
  overflow-wrap: anywhere;
}
.tp-rail-note-value.is-editable { cursor: text; }
.tp-rail-note-value.is-editable:hover { filter: brightness(var(--hover-brightness)); }
.tp-rail-note-value.is-empty { color: var(--color-muted); }
.tp-rail-note-value:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-rail-note-input {
  box-sizing: border-box; width: 100%; min-height: 88px;
  padding: 10px 14px;
  background: var(--color-secondary); border: 1.5px solid var(--color-border-control);
  border-radius: 14px;
  font: inherit; font-size: var(--font-size-body); line-height: 1.55;
  color: var(--color-foreground);
  resize: vertical; field-sizing: content;
}
.tp-rail-note-input:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-rail-edit-actions {
  display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px;
}
.tp-rail-edit-actions.is-replaced { flex-wrap: nowrap; }
.tp-rail-edit-actions.is-replaced .tp-btn-primary { flex-shrink: 1; min-width: 0; }
.tp-rail-edit-error { margin: 0; overflow-wrap: anywhere; }
.tp-rail-note-original {
  max-height: 40dvh; margin: 0 0 16px; padding: 10px 14px; overflow-y: auto;
  background: var(--color-tertiary); border-radius: 14px;
  font-size: var(--font-size-callout); line-height: 1.55;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.tp-rail-note-kbd { font-size: var(--font-size-caption); color: var(--color-muted); margin-right: auto; }
.tp-rail-note-kbd kbd {
  background: var(--color-tertiary); padding: 1px 6px; border-radius: var(--radius-xs);
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: var(--font-size-caption); border: 1px solid var(--color-border);
}
/* 鍵盤捷徑提示只在有實體鍵盤的裝置顯示；觸控裝置（無 hover + 粗指標）沒有 ⌘/esc 鍵。 */
@media (hover: none) and (pointer: coarse) {
  .tp-rail-note-kbd { display: none; }
}

.tp-rail-head-actions { display: inline-flex; align-items: center; flex-shrink: 0; }
`;

export const STOP_POI_CARD_STYLES = `
.tp-rail-alternates {
  display: flex; flex-direction: column; gap: 8px;
  padding: 12px; border-radius: 16px;
  background: var(--color-background);
}
.tp-rail-poi-list { display: flex; flex-direction: column; gap: 8px; }
.tp-rail-poi-card {
  display: flex; flex-direction: column; align-items: flex-start; gap: 8px;
  padding: 12px 14px; border-radius: 14px;
  background: var(--color-secondary);
}
.tp-rail-poi-head { display: flex; align-items: baseline; gap: 2px 8px; flex-wrap: wrap; }
.tp-rail-poi-name {
  font-size: var(--font-size-callout); font-weight: 600; line-height: 1.35;
  color: var(--color-foreground);
  overflow-wrap: anywhere;
}
.tp-rail-poi-type, .tp-rail-poi-card-meta, .tp-rail-poi-note {
  font-size: var(--font-size-footnote); line-height: 1.5;
  color: var(--color-muted);
  font-variant-numeric: tabular-nums;
}
.tp-rail-poi-desc {
  font-size: var(--font-size-subheadline); line-height: 1.5;
  color: var(--color-foreground);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.tp-rail-poi-actions { display: flex; flex-wrap: wrap; gap: 8px; }
`;

export const ENTRY_TIME_CHIP_STYLES = `
.tp-rail-time { font-weight: 600; color: var(--color-foreground); }
.tp-rail-time-chip {
  min-width: var(--spacing-tap-min); min-height: var(--spacing-tap-min);
  padding: 0; border: 0; background: none;
  font: inherit; font-weight: 600; text-align: left;
  color: var(--color-accent-text);
  cursor: pointer;
}
.tp-rail-time-chip span { text-decoration: underline dotted 1px; text-underline-offset: 5px; }
.tp-rail-time-chip.is-empty { font-weight: 400; color: var(--color-muted); }
.tp-rail-time-chip:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; border-radius: var(--radius-sm); }
.tp-rail-time-edit {
  order: 1; flex: 1 0 100%; min-width: 0;
  margin: 0 -12px 8px -16px;
  cursor: default;
}
.tp-rail-time-edit .tp-form-group { margin: 0; }
.tp-rail-time-edit .tp-form-group-card { background: none; }
.tp-rail-time-edit > :not(.tp-form-group) { margin: 8px 16px 0; }
`;

export const RAIL_MENU_STYLES = `
.tp-rail-menu-trigger {
  border: 0; background: transparent; cursor: pointer;
  /* #1638：觸控目標 44×44（⋯ 圖示仍 18px）。 */
  width: var(--spacing-tap-min); height: var(--spacing-tap-min); border-radius: var(--radius-full);
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--color-muted);
  transition: background 140ms, color 140ms;
}
.tp-rail-menu-trigger .svg-icon { width: 18px; height: 18px; }
.tp-rail-menu-trigger:hover { background: var(--color-hover, var(--color-secondary)); color: var(--color-foreground); }
.tp-rail-menu-trigger:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }

/* ⋯ menu：原生 Popover API（top-layer、
 * light-dismiss 免自寫）。top-layer 不隨 anchor → 開啟時 JS 依 trigger rect 設 top/left。 */
.tp-rail-menu {
  position: fixed; margin: 0; inset: auto;
  width: 256px; padding: 8px;
  /* 短視窗（landscape phone）夾在畫面內可捲，避免末項（刪除）落在畫面外不可及。 */
  max-height: calc(100dvh - 16px); overflow-y: auto;
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  border-radius: 28px;
  box-shadow: var(--shadow-lg);
  z-index: var(--z-modal, 9000);
}
.tp-rail-menu-item {
  display: flex; align-items: center; gap: 12px; width: 100%;
  min-height: var(--spacing-tap-min);
  padding: 6px 12px; border: 0; background: transparent;
  border-radius: 20px;
  font: inherit; font-size: var(--font-size-button);
  color: var(--color-foreground); text-align: left; cursor: pointer;
}
.tp-rail-menu-item .svg-icon { width: 22px; height: 22px; color: inherit; flex-shrink: 0; }
.tp-rail-menu-item:focus-visible { outline: none; background: var(--color-hover); box-shadow: inset 0 0 0 2px var(--color-focus-ring); }
.tp-rail-menu-item:hover { background: var(--color-hover); }
.tp-rail-menu-item.is-danger { color: var(--color-destructive); }
.tp-rail-menu-item:disabled { color: var(--color-muted); opacity: 0.55; background: transparent; cursor: default; }
.tp-rail-menu-quick { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; }
.tp-rail-menu-quick .tp-rail-menu-item { flex-direction: column; justify-content: center; gap: 4px; min-height: 60px; padding: 6px 4px; font-size: var(--font-size-footnote); }
.tp-rail-menu-check { display: inline-flex; margin-left: auto; }
.tp-rail-menu-item .tp-rail-menu-check .svg-icon { color: var(--color-accent-text); }
.tp-rail-menu-sep { height: 1px; margin: 6px 12px; background: var(--color-border); }
@media (hover: none) {
  [data-context-menu] { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
}

/* 拖拉排序 grip：rev2 只在排序模式（「調整順序」進入）顯示 — resting 列不放 grip（Apple 慣例：
 * 排序在 ⋯ 內，不在列上排 icon）。桌機 + 觸控一致由排序模式驅動。 */
`;

export const TIMELINE_RAIL_STYLES = `
.tp-rail-grip {
  border: 0; background: transparent;
  display: none; align-items: center; justify-content: center;
  width: 44px; height: 44px;
  cursor: grab; color: var(--color-accent-text);
  border-radius: var(--radius-sm);
  /* drag-vs-scroll：pan-y 讓垂直快滑仍捲動 timeline，長按走 TouchSensor 認定 reorder。 */
  touch-action: pan-y; flex-shrink: 0;
}
.tp-rail-body[data-sort-mode] .tp-rail-grip { display: inline-flex; }
.tp-rail-grip:active { cursor: grabbing; }
.tp-rail-grip:focus-visible { opacity: 1; outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
.tp-rail-grip .svg-icon { width: 20px; height: 20px; }

/* 2026-07-07 跨天拖拉：拖曳懸停本日 rail 時淡高亮（drop-target 回饋）。
 * neutral 陰影 + 淡底，不用 tone 框（tone 太淺別當框）。 */
.tp-rail-body.is-drop-target {
  background: var(--color-tertiary);
  border-radius: var(--radius-md);
  box-shadow: inset 0 0 0 2px var(--color-border);
  transition: background 120ms ease-out;
}
/* 空日 drop 槽：dashed 空槽提示可拖入（僅 dndManaged 空日 render 時出現）。 */
.tp-rail-body.is-empty-day {
  min-height: 56px;
  border: 1.5px dashed var(--color-border);
  border-radius: var(--radius-md);
  display: grid;
  place-items: center;
}
.tp-rail-body.is-empty-day::after {
  content: '拖曳停留點到這裡';
  font-size: var(--font-size-footnote);
  color: var(--color-muted);
}
`;

/** 全家族樣式，TimelineRail 注入一次。 */
export const TIMELINE_RAIL_SCOPED_STYLES = [
  RAIL_ROW_STYLES, STOP_POI_CARD_STYLES, ENTRY_TIME_CHIP_STYLES, RAIL_MENU_STYLES, TIMELINE_RAIL_STYLES,
].join('\n');
