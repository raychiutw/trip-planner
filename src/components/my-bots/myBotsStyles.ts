export const MY_BOTS_STYLES = `
.tp-mybot-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.tp-at-section-h .tp-btn { text-decoration: none; flex-shrink: 0; }
.tp-mybot-row { color: inherit; text-decoration: none; }
.tp-mybot-row:hover { background: var(--color-hover); }
.tp-mybot-row:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-at-section > .tp-mybot-row:last-child { border-radius: 0 0 var(--radius-lg) var(--radius-lg); }
.tp-mybot-summary { color: var(--color-foreground); margin: 6px 0 2px; }
.tp-mybot-chevron { color: var(--color-muted); flex-shrink: 0; display: grid; place-items: center; }
.tp-mybot-chevron .svg-icon { width: 16px; height: 16px; }
.tp-mybot-error { padding: 16px 20px 0; }
.tp-mybot-warn { margin-bottom: 16px; }
.tp-mybot-disclosure { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 52px; padding: 14px 20px; border: 0; background: transparent; border-radius: var(--radius-lg); font: inherit; font-size: var(--font-size-headline); font-weight: 700; color: var(--color-foreground); cursor: pointer; text-align: left; }
.tp-mybot-disclosure:hover { background: var(--color-hover); }
.tp-mybot-disclosure:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-mybot-disclosure .svg-icon { width: 16px; height: 16px; color: var(--color-muted); transition: transform 150ms; transform: rotate(90deg); }
.tp-mybot-disclosure[aria-expanded="false"] .svg-icon { transform: none; }
.tp-mybot-dl { margin: 0; padding: 16px 20px; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 10px 16px; font-size: var(--font-size-footnote); }
.tp-mybot-dl dt { color: var(--color-muted); white-space: nowrap; }
.tp-mybot-dl dd { margin: 0; overflow-wrap: anywhere; }
.tp-mybot-list { list-style: none; margin: 0; padding: 0; }
.tp-mybot-list li { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; padding: 12px 20px; font-size: var(--font-size-footnote); }
.tp-mybot-list li + li { border-top: 1px solid var(--color-border); }
.tp-mybot-list .tp-mybot-desc { color: var(--color-muted); }
.tp-mybot-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 8px; }
.tp-mybot-actions .tp-btn { text-decoration: none; }
@media (prefers-reduced-motion: reduce) { .tp-mybot-disclosure .svg-icon { transition: none; } }
@media (max-width: 600px) {
  .tp-mybot-row { flex-direction: row; align-items: center; }
  .tp-mybot-actions .tp-btn { flex: 1 1 auto; }
}
`;
