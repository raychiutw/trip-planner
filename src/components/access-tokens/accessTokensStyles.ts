export const ACCESS_TOKENS_STYLES = `
.tp-at-shell { min-height: 100%; background: var(--color-background); }
.tp-at-inner { max-width: 720px; margin: 0 auto; padding: 16px 16px 120px; }
.tp-at-inner.is-form { max-width: 640px; }
.tp-at-lead { margin: 4px 0 16px; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; max-width: 64ch; }
.tp-at-section { background: var(--color-secondary); border: 1px solid var(--color-border); border-radius: var(--radius-grouped); margin-bottom: 16px; }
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
.tp-at-meta { font-size: var(--font-size-caption); color: var(--color-muted); display: flex; gap: 12px; flex-wrap: wrap; }

.tp-at-empty { text-align: center; padding: 48px 24px; }
.tp-at-empty h3 { margin: 0 0 6px; font-size: var(--font-size-headline); }
.tp-at-empty p { margin: 0 auto 16px; color: var(--color-muted); font-size: var(--font-size-footnote); max-width: 42ch; }
.tp-at-loading { padding: 32px; text-align: center; color: var(--color-muted); }

.tp-at-warn { display: flex; gap: 10px; align-items: flex-start; border-radius: var(--radius-md); padding: 12px 14px; background: var(--color-warning-bg); color: var(--color-foreground); font-size: var(--font-size-footnote); line-height: 1.55; }
.tp-at-warn.is-danger { background: var(--color-destructive-bg); }
.tp-at-warn b { display: block; font-size: var(--font-size-callout); margin-bottom: 2px; }
.tp-at-warn-icon { flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warning); color: var(--color-background); font-weight: 800; font-size: 0.8125rem; }
.tp-at-warn.is-danger .tp-at-warn-icon { background: var(--color-destructive); }
.tp-at-from { border-radius: var(--radius-md); padding: 12px 14px; margin-top: 12px; background: var(--color-secondary); border: 1px solid var(--color-border); font-size: var(--font-size-footnote); line-height: 1.55; }
.tp-at-label { font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-muted); margin: 20px 4px 8px; display: block; }
.tp-at-input { width: 100%; box-sizing: border-box; min-height: 48px; padding: 0 14px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-secondary); color: var(--color-foreground); font: inherit; font-size: 16px; }
.tp-at-input:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-at-info { font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; margin: 8px 4px 0; }

.tp-at-trips { padding: 0 16px 8px 50px; border-top: 1px solid var(--color-border); }
.tp-at-trips .tp-check { padding: 10px 0; border-radius: 0; }
.tp-at-trips-empty { padding: 12px 0; font-size: var(--font-size-footnote); color: var(--color-muted); }

.tp-at-seg { display: flex; flex-wrap: wrap; gap: 8px; }
.tp-at-date { margin-top: 12px; max-width: 220px; }

@media (max-width: 600px) {
  .tp-at-row { flex-direction: column; align-items: stretch; gap: 12px; padding: 14px 16px; }
}
`;
