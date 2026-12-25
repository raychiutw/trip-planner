export const TRIP_TIME_COLUMNS_STYLES = `
.tp-time-cols {
  display: flex;
  gap: 12px;
}
.tp-time-col {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 72px;
}
.tp-time-col-label {
  text-align: center;
  font-size: var(--font-size-footnote);
  font-weight: 700;
  color: var(--color-muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--color-border);
  margin-bottom: 6px;
}
.tp-time-col-scroll {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  height: 240px;
  overflow-y: auto;
  scrollbar-width: thin;
  scroll-snap-type: y proximity;
  padding: 4px 2px;
}
.tp-time-col-scroll::-webkit-scrollbar {
  width: 4px;
}
.tp-time-col-scroll::-webkit-scrollbar-thumb {
  background: var(--color-border);
  border-radius: var(--radius-full);
}

.tp-time-cell {
  flex-shrink: 0;
  width: 100%;
  min-height: 40px;
  padding: 8px 12px;
  border: none;
  background: transparent;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: 1.125rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--color-foreground);
  cursor: pointer;
  transition: background-color var(--transition-duration-fast), color var(--transition-duration-fast);
  scroll-snap-align: center;
  text-align: center;
}
.tp-time-cell:hover {
  background: var(--color-accent-bg);
  color: var(--color-accent-text);
}
.tp-time-cell.is-selected {
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground);
  font-weight: 700;
}
.tp-time-cell:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
  box-shadow: 0 0 0 2px var(--color-background);
}
`;
