/**
 * TripDatePicker scoped styles (Variant B Spacious mockup).
 *
 * Trigger reuses .tp-input-short solo (v2.33.16 base). Popover overrides
 * react-day-picker .rdp-* classes to terracotta tokens.
 */
export const TRIP_DATE_PICKER_STYLES = `
.tp-date-picker {
  position: relative;
  width: 100%;
}

.tp-date-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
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
.tp-date-trigger:hover:not(:disabled) {
  border-color: var(--color-accent);
}
.tp-date-trigger:focus-visible,
.tp-date-trigger.is-open {
  border-color: var(--color-accent);
}
.tp-date-trigger.is-open {
  box-shadow: 0 0 0 3px var(--color-accent-bg);
}
.tp-date-trigger:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-date-trigger:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.tp-date-value {
  flex: 1;
  text-align: center;
  pointer-events: none;
  /* #1571：高度由固定 min-height 撐住，不再靠 placeholder 放大到 value 的字級。
   * 否則「選擇日期」比同頁其他 placeholder 大一截；有值／無值兩欄的高度仍一致（v2.33.120 要避免的落差）。 */
  display: flex; align-items: center; justify-content: center;
  min-height: 2.125rem;
}
.tp-date-value.is-placeholder {
  color: var(--color-muted);
  font-weight: 500;
  font-size: 1rem;
}
.tp-date-chev {
  width: 18px;
  height: 18px;
  color: var(--color-muted);
  flex-shrink: 0;
}

.tp-date-popover {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: var(--z-popover, 1100);
  background: var(--color-secondary);
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
  padding: 20px;
  animation: tp-date-pop var(--transition-duration-fast) ease-out;
}
@keyframes tp-date-pop {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Mobile responsive — full-width popover on narrow viewports */
@media (max-width: 480px) {
  .tp-date-popover {
    position: fixed;
    inset: auto 16px 16px;
  }
  .tp-date-popover .tp-calendar .rdp-root {
    --rdp-day-height: 40px;
    --rdp-day-width: 40px;
    --rdp-day_button-height: 40px;
    --rdp-day_button-width: 40px;
  }
}
`;
