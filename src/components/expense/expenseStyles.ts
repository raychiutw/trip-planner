export const EXPENSE_STYLES = `
.tp-xp-inner { max-width: 760px; margin: 0 auto; padding: 8px 16px calc(24px + var(--nav-overlay-h)); }
.tp-xp-inner[data-desk="true"] { max-width: 1180px; }
.tp-xp-h { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 16px 4px 8px; }
.tp-xp-h h2 { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-xp-sub { font-size: var(--font-size-footnote); color: var(--color-muted); }
.tp-xp-amt { font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
.tp-xp-pos { color: var(--color-success-text, var(--color-foreground)); }
.tp-xp-group { background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-grouped); overflow: hidden; }
.tp-xp-currency { padding: 12px 16px; }
.tp-xp-inner > .tp-xp-currency { margin-bottom: 16px; }
.tp-xp-currency-row { display: flex; flex-direction: column; gap: 8px; }
.tp-xp-currency-row > label { font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-foreground); }
.tp-xp-home[data-split="true"] { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; }
.tp-xp-list { list-style: none; margin: 0; padding: 0; }
.tp-xp-card { padding: 14px 16px; display: flex; flex-direction: column; gap: 4px; }
.tp-xp-bal { display: flex; align-items: baseline; gap: 8px; }
.tp-xp-big { font-size: var(--font-size-title2, 22px); font-weight: 700; }
.tp-xp-big[data-sign="pos"] { color: var(--color-success-text, var(--color-foreground)); }
.tp-xp-amt[data-sign="pos"] { color: var(--color-success-text, var(--color-foreground)); }
.tp-xp-settle-card { display: flex; flex-direction: column; }
.tp-xp-settle-card .tp-xp-group { border: 0; border-top: 1px solid var(--color-border); border-radius: 0; }
.tp-xp-settle-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 16px; }
.tp-xp-settle-head h3 { margin: 0; font-size: var(--font-size-headline); font-weight: 700; }
.tp-xp-badge { font-size: var(--font-size-footnote); font-weight: 600; padding: 2px 10px; border-radius: var(--radius-full); background: var(--color-accent-subtle); color: var(--color-accent-text); }
.tp-xp-settle-card .tp-xp-list > .tp-xp-field:first-child { border-top: 1px solid var(--color-border); }
.tp-xp-date { font-size: var(--font-size-footnote); color: var(--color-muted); margin: 14px 4px 6px; }
.tp-xp-swipe { position: relative; overflow: hidden; border-top: 1px solid var(--color-border); }
.tp-xp-swipe:first-child { border-top: 0; }
.tp-xp-swipe-del { position: absolute; inset: 0 0 0 auto; width: 88px; border: 0; background: var(--color-priority-high-dot); color: var(--color-accent-foreground); font: inherit; font-weight: 600; cursor: pointer; }
.tp-xp-row { position: relative; display: flex; align-items: center; gap: 12px; width: 100%; min-height: var(--list-row-min-h); padding: 10px 16px; border: 0; background: var(--color-background); font: inherit; color: inherit; text-align: left; cursor: pointer; transition: transform 200ms var(--transition-timing-function-apple); touch-action: pan-y; -webkit-touch-callout: none; user-select: none; }
.tp-xp-row:hover { background: var(--color-hover); }
.tp-xp-row-main { flex: 1; min-width: 0; }
.tp-xp-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tp-xp-row .svg-icon { width: 16px; height: 16px; color: var(--color-muted); flex: none; }
.tp-xp-pending { color: var(--color-muted); font-size: var(--font-size-caption); }
.tp-xp-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 36px 24px; }
.tp-xp-empty h2 { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-xp-empty p { margin: 0; color: var(--color-muted); font-size: var(--font-size-callout); line-height: 1.55; }

.tp-xp-table-wrap { overflow-x: auto; padding: 4px; }
.tp-xp-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: var(--font-size-callout); }
.tp-xp-table th { white-space: nowrap; text-align: left; font-weight: 600; font-size: var(--font-size-footnote); color: var(--color-muted); padding: 6px 10px; border-bottom: 1px solid var(--color-border); }
.tp-xp-table th.r, .tp-xp-table td.r { text-align: right; }
.tp-xp-table td { padding: 8px 10px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.tp-xp-table td.t { white-space: normal; min-width: 8em; }
.tp-xp-table tbody tr { cursor: default; }
.tp-xp-table tbody tr:nth-child(even) td { background: var(--color-secondary); }
.tp-xp-table tbody tr:hover td { background: var(--color-hover); }
.tp-xp-table tbody tr[aria-selected="true"] td { background: var(--color-accent-bg); color: var(--color-selected-fg); }
.tp-xp-table tbody tr[aria-selected="true"] .tp-xp-sub { color: var(--color-selected-fg); }
.tp-xp-table tbody tr:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
.tp-xp-table td:first-child { border-radius: 6px 0 0 6px; }
.tp-xp-table td:last-child { border-radius: 0 6px 6px 0; }
.tp-xp-narrow .tp-xp-opt { display: none; }

.tp-xp-menu { position: fixed; z-index: var(--z-modal, 60); min-width: 200px; padding: 4px; border-radius: var(--radius-md); background: var(--color-background); border: 1px solid var(--color-border); box-shadow: var(--shadow-lg); display: flex; flex-direction: column; gap: 1px; }
.tp-xp-menu button { display: flex; justify-content: space-between; gap: 24px; align-items: center; min-height: var(--spacing-tap-min); padding: 8px 12px; border: 0; border-radius: var(--radius-sm); background: transparent; font: inherit; font-size: var(--font-size-callout); color: var(--color-foreground); text-align: left; cursor: pointer; }
.tp-xp-menu button:hover, .tp-xp-menu button:focus-visible { background: var(--color-hover); }
.tp-xp-menu button[data-danger="true"] { color: var(--color-destructive); }
.tp-xp-menu hr { border: 0; border-top: 1px solid var(--color-border); margin: 3px 6px; }

.tp-xp-op { padding: 8px 16px 24px; display: flex; flex-direction: column; gap: 14px; }
.tp-xp-op-page { max-width: 640px; margin: 0 auto; width: 100%; box-sizing: border-box; padding-bottom: calc(24px + var(--nav-overlay-h)); }
.tp-xp-field { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 16px; min-height: 48px; border-top: 1px solid var(--color-border); }
.tp-xp-field:first-child { border-top: 0; }
.tp-xp-field > label, .tp-xp-field > .tp-xp-label { flex: 1; min-width: 0; }
.tp-xp-pop { appearance: none; -webkit-appearance: none; max-width: 60%; border: 0; min-height: var(--spacing-tap-min); padding: 6px 22px 6px 8px; border-radius: var(--radius-sm); font: inherit; color: var(--color-accent-text); text-align: right; text-align-last: right; cursor: pointer;
  background: transparent url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='14' viewBox='0 0 10 14'%3E%3Cpath d='M1 5l4-4 4 4M1 9l4 4 4-4' fill='none' stroke='%23946a44' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 6px center; }
.tp-xp-pop:hover { background-color: var(--color-hover); }
.tp-xp-text { flex: 1; min-width: 0; max-width: 60%; min-height: var(--spacing-tap-min); text-align: right; padding: 6px 4px; border: 0; background: transparent; font: inherit; color: var(--color-foreground); }
.tp-xp-text::placeholder { color: var(--color-muted); }
.tp-xp-amount { flex: 1; min-width: 0; min-height: var(--spacing-tap-min); border: 0; background: transparent; font: inherit; font-size: var(--font-size-title1, 28px); font-weight: 700; font-variant-numeric: tabular-nums; color: var(--color-foreground); }
.tp-xp-amount::placeholder { color: var(--color-muted); font-weight: 400; }
.tp-xp-dateinput { border: 0; background: var(--color-secondary); border-radius: var(--radius-sm); padding: 6px 10px; min-height: var(--spacing-tap-min); font: inherit; color: var(--color-foreground); }
.tp-xp-num { width: 6.5em; min-height: var(--spacing-tap-min); text-align: right; padding: 4px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-background); font: inherit; font-variant-numeric: tabular-nums; color: var(--color-foreground); }
.tp-xp-checkrow { position: relative; flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; min-height: var(--spacing-tap-min); cursor: pointer; border-radius: var(--radius-sm); }
.tp-xp-checkrow input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.tp-xp-checkrow:focus-within { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
.tp-xp-box { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border: 2px solid var(--color-muted); border-radius: 50%; color: var(--color-accent-foreground); box-sizing: border-box; }
.tp-xp-box svg { width: 14px; height: 14px; visibility: hidden; }
.tp-xp-checkrow input:checked + .tp-xp-box { background: var(--color-accent-fill); border-color: var(--color-accent-fill); }
.tp-xp-checkrow input:checked + .tp-xp-box svg { visibility: visible; }
.tp-xp-seg { display: flex; background: var(--color-secondary); border-radius: 9px; padding: 2px; }
.tp-xp-seg button { flex: 1; min-height: var(--spacing-tap-min); border: 0; background: transparent; padding: 6px 8px; border-radius: 7px; font: inherit; font-size: var(--font-size-callout); color: var(--color-foreground); cursor: pointer; }
.tp-xp-seg button[aria-checked="true"] { background: var(--color-background); font-weight: 600; box-shadow: var(--shadow-sm); }
.tp-xp-error { color: var(--color-destructive); font-size: var(--font-size-footnote); margin: 0 4px; }
.tp-xp-diff { color: var(--color-destructive); font-weight: 600; }
.tp-xp-sec { font-size: var(--font-size-footnote); color: var(--color-muted); margin: 0 4px -8px; }
.tp-xp-destructive { width: 100%; min-height: var(--spacing-tap-min); color: var(--color-destructive); background: none; border: 0; font: inherit; padding: 0 16px; text-align: left; cursor: pointer; }
.tp-xp-av { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--color-accent-bg); color: var(--color-selected-fg); font-weight: 600; font-size: 14px; }
.tp-xp-av[data-linked="false"] { background: var(--color-background); border: 1px solid var(--color-border); color: var(--color-muted); }
.tp-xp-switch { appearance: none; -webkit-appearance: none; flex: none; width: 51px; height: 31px; box-sizing: content-box; border: 7px solid transparent; background-clip: padding-box; border-radius: 22px; background: var(--color-tertiary); position: relative; cursor: pointer; transition: background 150ms; margin: 0; }
.tp-xp-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: var(--color-switch-thumb); box-shadow: var(--shadow-sm); transition: transform 150ms; }
.tp-xp-switch:checked { background: var(--color-accent-fill); }
.tp-xp-switch:checked::after { transform: translateX(20px); }
.tp-xp-switch:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }

.tp-xp-pane { min-height: 100%; display: flex; flex-direction: column; }
.tp-xp-pane-body { flex: 1; }
.tp-xp-headbtn { min-height: var(--spacing-tap-min); padding: 0 12px; border-radius: var(--radius-md); border: 0; background: transparent; color: var(--color-accent-text); font: inherit; font-weight: 600; cursor: pointer; }
/* #1877：手機頂列「完成」＝主色圓形打勾鈕（同 .tp-titlebar-action--done） */
.tp-xp-headbtn--icon { display: inline-grid; place-items: center; width: var(--spacing-tap-min); height: var(--spacing-tap-min); padding: 0; border-radius: var(--radius-full); background: var(--color-accent-fill); color: var(--color-accent-foreground); }
.tp-xp-headbtn--icon:hover { background: var(--color-accent-deep); }
.tp-xp-headbtn--icon:disabled { opacity: 0.5; cursor: not-allowed; }
.tp-xp-headbtn--icon .svg-icon { width: 22px; height: 22px; }
.tp-xp-headbtn:hover { background: var(--color-hover); }
.tp-xp-headbtn--icon:hover:not(:disabled) { background: var(--color-accent-deep); }
.tp-xp-headbtn:disabled { color: var(--color-muted); cursor: default; background: transparent; }

.tp-xp-sheet-backdrop { position: fixed; inset: 0; z-index: var(--z-modal, 60); background: var(--color-overlay); display: flex; justify-content: center; align-items: flex-start; }
.tp-xp-sheet { width: 100%; height: 100dvh; display: flex; flex-direction: column; background: var(--color-secondary); color: var(--color-foreground); outline: none; }
.tp-xp-sheet-head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; padding: calc(env(safe-area-inset-top, 0px) + 6px) 8px 6px; border-bottom: 1px solid var(--color-border); background: var(--color-background); }
.tp-xp-sheet-head h2 { margin: 0; font-size: var(--font-size-headline); font-weight: 700; text-align: center; }
.tp-xp-sheet-head .tp-xp-headbtn:first-child { justify-self: start; font-weight: 400; }
.tp-xp-sheet-head .tp-xp-headbtn:last-child { justify-self: end; }
.tp-xp-sheet-body { flex: 1; overflow: auto; }
.tp-xp-sheet-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px 16px; }
.tp-xp-sheet-foot .tp-btn { min-width: 88px; }
.tp-xp-sheet[data-desk="true"] { width: 540px; height: auto; max-height: calc(100dvh - 96px); margin-top: 64px; border-radius: 16px; box-shadow: var(--shadow-lg); overflow: hidden; background: var(--color-background); }
.tp-xp-sheet[data-desk="true"] .tp-xp-sheet-title { margin: 0; padding: 18px 20px 4px; font-size: var(--font-size-headline); font-weight: 700; }
.tp-xp-sheet[data-desk="true"] .tp-xp-group { background: var(--color-secondary); }
`;
