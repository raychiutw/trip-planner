export const EXPENSE_STATE_STYLES = `
.tp-expense-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px 24px; text-align: center; }
.tp-expense-state h2 { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-expense-state p { max-width: 20em; margin: 0; color: var(--color-muted); font-size: var(--font-size-callout); line-height: 1.55; }
.tp-expense-state .tp-btn { margin-top: 8px; }
.tp-expense-state-icon { display: grid; place-items: center; width: 76px; height: 76px; margin-bottom: 10px; border-radius: 24px; background: var(--color-accent-bg); color: var(--color-accent-text); }
.tp-expense-state-icon .svg-icon { width: 34px; height: 34px; }
`;

export const EXPENSE_STYLES = `
.tp-xp-inner { max-width: 760px; margin: 0 auto; padding: 8px 16px calc(24px + var(--nav-overlay-h)); }
.tp-xp-h { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 16px 4px 8px; }
.tp-xp-h h2 { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-xp-sub { font-size: var(--font-size-footnote); color: var(--color-muted); }
.tp-xp-amt { font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
.tp-xp-group { background: var(--color-secondary); border-radius: var(--radius-grouped); overflow: hidden; }
.tp-xp-currency { padding: 12px 16px; }
.tp-xp-inner > .tp-xp-currency { margin-bottom: 16px; }
.tp-xp-currency-row { display: flex; flex-direction: column; gap: 8px; }
.tp-xp-currency-row > label { font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-foreground); }
.tp-xp-list { list-style: none; margin: 0; padding: 0; }
.tp-xp-swipe { position: relative; overflow: hidden; border-top: 1px solid var(--color-border); }
.tp-xp-swipe:first-child { border-top: 0; }
.tp-xp-swipe-del { position: absolute; inset: 0 0 0 auto; width: 88px; border: 0; background: var(--color-priority-high-dot); color: var(--color-accent-foreground); font: inherit; font-weight: 600; cursor: pointer; }
.tp-xp-row { position: relative; display: flex; align-items: center; gap: 12px; width: 100%; min-height: var(--list-row-min-h); padding: 10px 16px; border: 0; background: var(--color-secondary); font: inherit; color: inherit; text-align: left; cursor: pointer; transition: transform 200ms var(--transition-timing-function-apple); touch-action: pan-y; -webkit-touch-callout: none; user-select: none; }
.tp-xp-row:hover { background: var(--color-hover); }
.tp-xp-row-main { flex: 1; min-width: 0; }
.tp-xp-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tp-xp-row .svg-icon { width: 16px; height: 16px; color: var(--color-muted); flex: none; }
.tp-xp-row .tp-xp-cat .svg-icon { width: 20px; height: 20px; color: inherit; }
.tp-xp-cat { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--tone-bg); color: var(--tone-text); }
.tp-xp-tag { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 10px; background: var(--tone-bg); color: var(--tone-text); font-size: var(--font-size-footnote); font-weight: 600; white-space: nowrap; }
.tp-xp-strong, .tp-xp-row-title { font-weight: 600; }
.tp-xp-muted { color: var(--color-muted); }
.tp-xp-note { white-space: pre-wrap; }
.tp-xp-ok { display: inline-flex; color: var(--color-accent-text); }
.tp-xp-pair { flex: none; display: inline-flex; align-items: center; gap: 6px; color: var(--color-muted); }
.tp-xp-pair > .svg-icon { width: 16px; height: 16px; }
.tp-xp-hero-amount { font-size: var(--font-size-title1, 28px); font-weight: 700; font-variant-numeric: tabular-nums; color: var(--color-foreground); overflow-wrap: anywhere; }
.tp-xp-pending { color: var(--color-muted); font-size: var(--font-size-caption); }

.tp-xp-table-wrap { overflow-x: auto; margin: -4px; padding: 4px; }
.tp-xp-table { border-radius: var(--radius-grouped); background: var(--color-secondary); width: 100%; border-collapse: separate; border-spacing: 0; font-size: var(--font-size-callout); }
.tp-xp-table th { white-space: nowrap; text-align: left; font-weight: 600; font-size: var(--font-size-footnote); color: var(--color-selected-fg); background: var(--color-accent-bg); padding: 10px 12px; }
.tp-xp-table th.r, .tp-xp-table td.r { text-align: right; }
.tp-xp-table td { padding: 14px 12px; border-top: 1px solid var(--color-border); font-variant-numeric: tabular-nums; white-space: nowrap; }
.tp-xp-table td.t { white-space: normal; min-width: 8em; }
.tp-xp-table tbody tr { cursor: pointer; }
.tp-xp-table tbody tr:hover td { background: var(--color-hover); }
.tp-xp-table tbody tr[aria-selected="true"] td { background: var(--color-accent-bg); color: var(--color-selected-fg); }
.tp-xp-table tbody tr[aria-selected="true"] .tp-xp-sub { color: var(--color-selected-fg); }
.tp-xp-table tbody tr:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-xp-table th:first-child, .tp-xp-narrow .tp-xp-table th:nth-child(2) { border-top-left-radius: var(--radius-grouped); }
.tp-xp-table th:last-child { border-top-right-radius: var(--radius-grouped); }
.tp-xp-table tr:last-child td:first-child, .tp-xp-narrow .tp-xp-table tr:last-child td:nth-child(2) { border-bottom-left-radius: var(--radius-grouped); }
.tp-xp-table tr:last-child td:last-child { border-bottom-right-radius: var(--radius-grouped); }
.tp-xp-narrow .tp-xp-opt { display: none; }
.tp-xp-narrow .tp-xp-table th, .tp-xp-narrow .tp-xp-table td { padding-left: 6px; padding-right: 6px; }
.tp-xp-narrow .tp-xp-table :is(th, td):nth-child(2) { padding-left: 14px; }
.tp-xp-narrow .tp-xp-table :is(th, td):last-child { padding-right: 14px; }
.tp-xp-narrow .tp-xp-table td.t { min-width: 5em; }
.tp-xp-narrow .tp-xp-table td:last-child { white-space: normal; }

.tp-xp-menu { position: fixed; z-index: var(--z-modal, 60); min-width: 200px; padding: 4px; border-radius: var(--radius-md); background: var(--color-secondary); border: 1px solid var(--color-border); box-shadow: var(--shadow-lg); display: flex; flex-direction: column; gap: 1px; }
.tp-xp-menu button .svg-icon { width: 20px; height: 20px; }
.tp-xp-menu button { display: flex; gap: 12px; align-items: center; min-height: var(--spacing-tap-min); padding: 8px 12px; border: 0; border-radius: var(--radius-sm); background: transparent; font: inherit; font-size: var(--font-size-callout); color: var(--color-foreground); text-align: left; cursor: pointer; }
.tp-xp-menu button:hover, .tp-xp-menu button:focus-visible { background: var(--color-hover); }
.tp-xp-menu button[data-danger="true"] { color: var(--color-destructive); }
.tp-xp-menu hr { border: 0; border-top: 1px solid var(--color-border); margin: 3px 6px; }

.tp-xp-op { padding: 8px 16px 24px; }
.tp-xp-op > * + * { margin-top: 14px; }
.tp-xp-op > .tp-form-group { margin: 22px 0 0; }
.tp-xp-op > .tp-brand-hero, .tp-xp-op > .tp-alert-panel { margin: 0; }
.tp-xp-op > .tp-alert-panel + *, .tp-xp-op > .tp-brand-hero + * { margin-top: 14px; }
.tp-xp-inner > .tp-brand-hero, .tp-xp-inner > .tp-alert-panel, .tp-xp-conflicts-entry > .tp-alert-panel { margin: 0 0 14px; }
.tp-xp-op > .tp-alert-panel, .tp-xp-inner > .tp-alert-panel, .tp-xp-conflicts-entry > .tp-alert-panel { align-items: center; padding: 8px 12px; border: 0; }
.tp-xp-date { margin-top: 22px; }
.tp-xp-op-page { max-width: 640px; margin: 0 auto; width: 100%; box-sizing: border-box; padding-bottom: calc(24px + var(--nav-overlay-h)); }
.tp-xp-field { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 16px; min-height: 48px; border-top: 1px solid var(--color-border); }
.tp-xp-field:first-child { border-top: 0; }
.tp-xp-field > label, .tp-xp-field > .tp-xp-label { flex: 1; min-width: 0; }
.tp-xp-pop { appearance: none; -webkit-appearance: none; max-width: 60%; border: 0; min-height: var(--spacing-tap-min); padding: 6px 22px 6px 8px; border-radius: var(--radius-sm); font: inherit; color: var(--color-accent-text); text-align: right; text-align-last: right; cursor: pointer;
  background: transparent url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='14' viewBox='0 0 10 14'%3E%3Cpath d='M1 5l4-4 4 4M1 9l4 4 4-4' fill='none' stroke='%23946a44' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 6px center; }
.tp-xp-pop:hover { background-color: var(--color-hover); }
.tp-xp-text { flex: 1; min-width: 0; max-width: 60%; min-height: var(--spacing-tap-min); text-align: right; padding: 6px 4px; border: 0; background: transparent; font: inherit; color: var(--color-foreground); }
.tp-xp-text::placeholder { color: var(--color-muted); }
.tp-xp-num { width: 6.5em; min-height: var(--spacing-tap-min); text-align: right; padding: 4px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-secondary); font: inherit; font-variant-numeric: tabular-nums; color: var(--color-foreground); }
.tp-xp-error { color: var(--color-destructive); font-size: var(--font-size-footnote); margin: 0 4px; }
.tp-xp-av { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--color-accent-bg); color: var(--color-selected-fg); font-weight: 600; font-size: 14px; }
.tp-xp-av[data-linked="false"] { background: var(--color-secondary); border: 1px solid var(--color-border); color: var(--color-muted); }
.tp-xp-switch { appearance: none; -webkit-appearance: none; flex: none; width: 51px; height: 31px; box-sizing: content-box; border: 7px solid transparent; background-clip: padding-box; border-radius: 22px; background: var(--color-tertiary); position: relative; cursor: pointer; transition: background 150ms; margin: 0; }
.tp-xp-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: var(--color-switch-thumb); box-shadow: var(--shadow-sm); transition: transform 150ms; }
.tp-xp-switch:checked { background: var(--color-accent-fill); }
.tp-xp-switch:checked::after { transform: translateX(20px); }
.tp-xp-switch:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }

.tp-xp-pane { min-height: 100%; display: flex; flex-direction: column; }
.tp-xp-pane-body { flex: 1; }

.tp-xp-amount-head { margin: 8px 0 18px; text-align: center; }
.tp-xp-amount-line { display: flex; align-items: center; justify-content: center; gap: 8px; }
.tp-xp-amount { min-width: var(--spacing-tap-min); max-width: 100%; min-height: 64px; padding: 0 4px; border: 0; border-radius: var(--radius-sm); background: transparent; font: inherit; font-size: 52px; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; color: var(--color-foreground); }
.tp-xp-amount[data-size="m"] { font-size: 40px; }
.tp-xp-amount[data-size="s"] { font-size: 28px; }
.tp-xp-amount::placeholder { color: var(--color-muted); opacity: 1; }
.tp-xp-split-method { padding: 12px 14px; }
.tp-form-group-card > .tp-xp-split-method + *::before { display: none; }
.tp-xp-who { position: relative; flex: 1 1 auto; min-width: 0; min-height: 44px; margin: -4px 0; display: flex; align-items: center; gap: 12px; border-radius: var(--radius-sm); cursor: pointer; }
.tp-xp-who:has(> input:focus-visible) { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-xp-split-input, .tp-xp-repay-amount { min-width: 0; min-height: 44px; margin: -4px 0; padding: 0 4px; border: 0; border-radius: var(--radius-sm); background: transparent; font: inherit; font-size: var(--font-size-body); font-variant-numeric: tabular-nums; text-align: right; color: var(--color-foreground); }
.tp-xp-split-input { flex: none; width: 7em; }
.tp-xp-repay-amount { flex: 1 1 50%; }
.tp-xp-split-input::placeholder, .tp-xp-repay-amount::placeholder { color: var(--color-muted); opacity: 1; }
.tp-xp-amount:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-xp-split-input:focus-visible, .tp-xp-repay-amount:focus-visible { outline: none; }
`;
