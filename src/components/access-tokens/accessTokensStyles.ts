export const ACCESS_TOKENS_STYLES = `
.tp-at-shell { min-height: 100%; background: var(--color-secondary); }
.tp-at-inner { max-width: 720px; margin: 0 auto; padding: 16px 16px 120px; }
.tp-at-inner.is-form { max-width: 640px; }
.tp-at-lead { margin: 4px 0 16px; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; max-width: 64ch; }
.tp-at-section { background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-grouped); margin-bottom: 16px; }
.tp-at-section-h { display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; border-bottom: 1px solid var(--color-border); }
.tp-at-section-h h2 { margin: 0; font-size: var(--font-size-headline); font-weight: 700; }
.tp-at-count { font-size: var(--font-size-caption2); font-weight: 600; color: var(--color-muted); background: var(--color-tertiary); padding: 2px 8px; border-radius: var(--radius-full); }
body.dark .tp-at-count { color: var(--color-foreground); }
.tp-at-pill { display: inline-flex; align-items: center; background: var(--color-tertiary); color: var(--color-foreground); border-radius: var(--radius-xs); padding: 2px 6px; font-size: var(--font-size-caption2); font-weight: 600; white-space: nowrap; }
.tp-at-pill.is-write { background: var(--color-warning-bg); }
.tp-at-badge-soon { font-size: var(--font-size-caption2); font-weight: 700; padding: 2px 8px; border-radius: var(--radius-full); background: var(--color-warning-bg); color: var(--color-foreground); }

.tp-at-row { display: flex; gap: 16px; align-items: center; padding: 16px 20px; }
.tp-at-row + .tp-at-row { border-top: 1px solid var(--color-border); }
.tp-at-main { flex: 1; min-width: 0; }
.tp-at-name { font-weight: 700; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; overflow-wrap: anywhere; }
.tp-at-pills { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; }
.tp-at-meta { font-size: var(--font-size-caption); color: var(--color-muted); display: flex; gap: 12px; flex-wrap: wrap; }
.tp-at-actions { display: flex; gap: 8px; flex-shrink: 0; }
.tp-at-expiry { display: flex; align-items: center; gap: 10px; margin-top: 8px; font-size: var(--font-size-caption); }
.tp-at-meter { flex: 0 0 120px; height: 6px; border-radius: 3px; background: var(--color-tertiary); overflow: hidden; }
.tp-at-meter span { display: block; height: 100%; background: var(--color-accent-fill); }
.tp-at-meter.is-soon span { background: var(--color-warning); }
.tp-at-expiry-text { color: var(--color-muted); }
.tp-at-expiry-text.is-soon { color: var(--color-foreground); font-weight: 600; }
.tp-at-limit { margin: -8px 4px 16px; font-size: var(--font-size-footnote); color: var(--color-muted); }

.tp-at-empty { text-align: center; padding: 48px 24px; }
.tp-at-empty h3 { margin: 0 0 6px; font-size: var(--font-size-headline); }
.tp-at-empty p { margin: 0 auto 16px; color: var(--color-muted); font-size: var(--font-size-footnote); max-width: 42ch; }
.tp-at-loading { padding: 32px; text-align: center; color: var(--color-muted); }

.tp-at-warn { display: flex; gap: 10px; align-items: flex-start; border-radius: var(--radius-md); padding: 12px 14px; background: var(--color-warning-bg); color: var(--color-foreground); font-size: var(--font-size-footnote); line-height: 1.55; }
.tp-at-warn.is-danger { background: var(--color-destructive-bg); }
.tp-at-warn b { display: block; font-size: var(--font-size-callout); margin-bottom: 2px; }
.tp-at-warn-icon { flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warning); color: var(--color-background); font-weight: 800; font-size: 0.8125rem; }
.tp-at-warn.is-danger .tp-at-warn-icon { background: var(--color-destructive); }
.tp-at-from { border-radius: var(--radius-md); padding: 12px 14px; margin-top: 12px; background: var(--color-background); border: 1px solid var(--color-border); font-size: var(--font-size-footnote); line-height: 1.55; }
.tp-at-label { font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-muted); margin: 20px 4px 8px; display: block; }
.tp-at-input { width: 100%; box-sizing: border-box; min-height: 48px; padding: 0 14px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-background); color: var(--color-foreground); font: inherit; font-size: 16px; }
.tp-at-input:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-at-info { font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; margin: 8px 4px 0; }
.tp-at-error { font-size: var(--font-size-footnote); color: var(--color-destructive); margin: 12px 4px 0; }

.tp-at-trips { padding: 0 16px 8px 50px; border-top: 1px solid var(--color-border); }
.tp-at-trips .tp-check { padding: 10px 0; border-radius: 0; }
.tp-at-trips-empty { padding: 12px 0; font-size: var(--font-size-footnote); color: var(--color-muted); }

.tp-at-seg { display: flex; flex-wrap: wrap; gap: 8px; }
.tp-at-seg button { min-height: 44px; padding: 0 14px; border-radius: var(--radius-full); border: 1px solid var(--color-border); background: var(--color-background); font: inherit; font-size: var(--font-size-footnote); font-weight: 600; color: var(--color-foreground); cursor: pointer; }
.tp-at-seg button[aria-pressed="true"] { background: var(--color-accent-fill); border-color: var(--color-accent-fill); color: var(--color-accent-foreground); }
.tp-at-seg button:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-at-date { margin-top: 12px; max-width: 220px; }

.tp-at-backdrop { position: fixed; inset: 0; z-index: var(--z-modal, 9000); background: rgba(20, 14, 9, 0.42); display: grid; place-items: center; padding: 16px; }
.tp-at-dialog { background: var(--color-background); color: var(--color-foreground); border: 1px solid var(--color-border); border-radius: var(--radius-xl); width: 100%; max-width: 520px; max-height: calc(100dvh - 32px); overflow: auto; padding: 24px; box-shadow: var(--shadow-lg); display: flex; flex-direction: column; gap: 14px; box-sizing: border-box; }
.tp-at-dialog h2 { margin: 0; font-size: var(--font-size-title3); overflow-wrap: anywhere; }
.tp-at-code { display: flex; align-items: center; gap: 8px; background: var(--color-tertiary); border-radius: var(--radius-md); padding: 10px 12px; font-family: 'SF Mono', ui-monospace, monospace; font-size: var(--font-size-footnote); }
.tp-at-code code { flex: 1; min-width: 0; word-break: break-all; }
.tp-at-code pre { flex: 1; min-width: 0; margin: 0; white-space: pre-wrap; word-break: break-all; font: inherit; }
.tp-at-code.is-block { align-items: flex-start; }
.tp-at-code button { flex-shrink: 0; }
.tp-at-sub { font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-muted); margin: 4px 0 6px; }

@media (max-width: 600px) {
  .tp-at-row { flex-direction: column; align-items: stretch; gap: 12px; padding: 14px 16px; }
  .tp-at-actions { justify-content: flex-end; }
  .tp-at-meter { flex: 1 1 auto; }
  .tp-at-code.is-block { flex-direction: column; align-items: stretch; }
}
`;
