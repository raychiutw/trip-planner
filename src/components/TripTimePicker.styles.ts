/**
 * TripTimePicker scoped styles.
 *
 * Trigger reuses tp-input-short solo visual (22px bold center, 44px).
 * Popover: 2-column scrolling lists (hour + minute).
 */
export const TRIP_TIME_PICKER_STYLES = `
.tp-time-picker {
  position: relative;
  width: 100%;
}

.tp-time-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 12px 14px;
  min-height: var(--spacing-tap-min, 44px);
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-secondary);
  color: var(--color-foreground);
  font: inherit;
  font-size: 1.375rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: center;
  cursor: pointer;
  transition: border-color var(--transition-duration-fast), box-shadow var(--transition-duration-fast);
  -webkit-appearance: none;
  appearance: none;
}
.tp-time-trigger:hover:not(:disabled) {
  border-color: var(--color-accent);
}
.tp-time-trigger:focus-visible,
.tp-time-trigger[data-open] {
  border-color: var(--color-accent);
}
.tp-time-trigger[data-open] {
  box-shadow: 0 0 0 3px var(--color-accent-bg);
}
.tp-time-trigger:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-time-trigger:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.tp-time-trigger.is-placeholder .tp-time-value {
  color: var(--color-muted);
  font-weight: 500;
}
.tp-time-value {
  flex: 1;
  text-align: center;
  pointer-events: none;
}
.tp-time-chev {
  width: 18px;
  height: 18px;
  color: var(--color-muted);
  flex-shrink: 0;
}

/* === Popover === */
.tp-time-popover {
  background: var(--color-secondary);
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
  padding: 12px;
  z-index: var(--z-popover, 1100);
  outline: none;
  animation: tp-time-pop var(--transition-duration-fast) ease-out;
}
@keyframes tp-time-pop {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
}

/* clearable：popover 底部「清除時間」按鈕（把值設回空字串）。 */
.tp-time-footer {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
  display: flex;
  justify-content: center;
}
.tp-time-clear {
  min-height: var(--spacing-tap-min, 44px);
  padding: 0 18px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-tertiary);
  color: var(--color-muted);
  font: inherit;
  font-size: var(--font-size-footnote);
  font-weight: 600;
  cursor: pointer;
  transition: border-color var(--transition-duration-fast), color var(--transition-duration-fast);
}
.tp-time-clear:hover {
  border-color: var(--color-destructive);
  color: var(--color-destructive);
}
.tp-time-clear:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
  box-shadow: 0 0 0 2px var(--color-background);
}
`;
