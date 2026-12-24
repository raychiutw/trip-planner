export const MY_BOTS_STYLES = `
.tp-mybot-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.tp-at-section-h .tp-btn { text-decoration: none; flex-shrink: 0; }
.tp-mybot-row { color: inherit; text-decoration: none; }
.tp-mybot-row:hover { background: var(--color-hover); }
.tp-mybot-row:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-at-section > .tp-mybot-row:last-child { border-radius: 0 0 var(--radius-grouped) var(--radius-grouped); }
.tp-mybot-summary { color: var(--color-foreground); margin: 6px 0 2px; }
.tp-mybot-chevron { color: var(--color-muted); flex-shrink: 0; display: grid; place-items: center; }
.tp-mybot-chevron .svg-icon { width: 16px; height: 16px; }
.tp-mybot-error { padding: 16px 20px 0; }
.tp-mybot-warn { margin-bottom: 16px; }
.tp-mybot-recreate { text-decoration: none; }
.tp-mybot-recreate:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
@media (max-width: 600px) {
  .tp-mybot-row { flex-direction: row; align-items: center; }
}
`;
