export const TRIP_CALENDAR_STYLES = `
/* === react-day-picker overrides (.rdp-*) === */
.tp-calendar .rdp-root {
  --rdp-accent-color: var(--color-accent);
  --rdp-accent-background-color: var(--color-accent-bg);
  --rdp-background-color: var(--color-secondary);
  --rdp-today-color: var(--color-accent-deep);
  --rdp-disabled-opacity: 0.35;
  --rdp-outside-opacity: 0.4;
  --rdp-day-height: 44px;
  --rdp-day-width: 44px;
  --rdp-day_button-height: 44px;
  --rdp-day_button-width: 44px;
  --rdp-day_button-border-radius: var(--radius-md);
  --rdp-nav-height: 44px;
  --rdp-weekday-text-transform: none;
  --rdp-weekday-padding: 0 0 8px 0;
  font-family: inherit;
  color: var(--color-foreground);
  margin: 0;
}

.tp-calendar .rdp-month_caption {
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--color-foreground);
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--color-border);
  justify-content: center;
}

.tp-calendar .rdp-nav {
  position: absolute;
  top: 12px;
  right: 0;
  gap: 6px;
  z-index: 1;
}
.tp-calendar .rdp-nav button {
  width: 36px;
  height: 36px;
  border: 1px solid var(--color-border);
  background: var(--color-secondary);
  border-radius: var(--radius-sm);
  color: var(--color-foreground);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.tp-calendar .rdp-nav button:hover {
  background: var(--color-accent-bg);
  border-color: var(--color-accent);
  color: var(--color-accent-text);
}
.tp-calendar .rdp-nav button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.tp-calendar .rdp-nav button svg {
  width: 16px;
  height: 16px;
}

.tp-calendar .rdp-weekday {
  font-size: var(--font-size-footnote);
  font-weight: 600;
  color: var(--color-muted);
}

.tp-calendar .rdp-day {
  font-size: 0.9375rem;
  font-variant-numeric: tabular-nums;
}
.tp-calendar .rdp-day_button {
  border: none;
  background: transparent;
  color: var(--color-foreground);
  font-weight: 500;
  border-radius: var(--radius-md);
  transition: background-color var(--transition-duration-fast), color var(--transition-duration-fast);
}
.tp-calendar .rdp-day_button:hover:not(:disabled) {
  background: var(--color-accent-bg);
  color: var(--color-accent-text);
}
.tp-calendar .rdp-outside .rdp-day_button {
  color: var(--color-muted);
  opacity: 0.4;
}
.tp-calendar .rdp-today:not(.rdp-selected) .rdp-day_button {
  border: 1.5px solid var(--color-accent);
  color: var(--color-accent-text);
  font-weight: 700;
}
.tp-calendar .rdp-selected .rdp-day_button {
  background: var(--color-accent-fill);
  color: var(--color-accent-foreground);
  font-weight: 700;
  box-shadow: var(--shadow-sm);
}
.tp-calendar .rdp-disabled .rdp-day_button {
  opacity: 0.35;
  cursor: not-allowed;
}
.tp-calendar .rdp-day_button:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
  box-shadow: 0 0 0 2px var(--color-background);
}

.tp-form-picker-panel .tp-calendar .rdp-root { --rdp-day-width: 14.28%; }
.tp-form-picker-panel .tp-calendar .rdp-months, .tp-form-picker-panel .tp-calendar .rdp-month { width: 100%; max-width: none; }
.tp-form-picker-panel .tp-calendar .rdp-month_grid { width: 100%; table-layout: fixed; }
.tp-form-picker-panel .tp-calendar .rdp-day_button { margin: 0 auto; border-radius: 50%; }
.tp-form-picker-panel .tp-calendar .rdp-month_caption { justify-content: flex-start; height: 44px; margin: 0; padding: 0; border: 0; font-size: var(--font-size-headline); }
.tp-form-picker-panel .tp-calendar .rdp-nav { top: 0; gap: 0; }
.tp-form-picker-panel .tp-calendar .rdp-nav button { width: 44px; height: 44px; border: 0; border-radius: 50%; }
`;
