/**
 * TripTimePicker — terracotta-themed time picker (replaces native type="time").
 *
 * Variant: tp-input-short solo trigger (22px bold center, 44px tap target).
 * Popover: two-column scrolling lists (hour 00-23 + minute 00/05/10/.../55).
 * Wraps `@headlessui/react` Popover for portal positioning + outside-click + a11y.
 *
 * I/O: "HH:MM" string. Empty string ("") => placeholder shown.
 */
import { useId, useMemo } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';

import TripTimeColumns, { parseHHMM } from './TripTimeColumns';
import { TRIP_TIME_PICKER_STYLES } from './TripTimePicker.styles';

export interface TripTimePickerProps {
  value: string;
  onChange: (value: string) => void;
  /** Minute step (default 5). Use 1 for minute-precise input. */
  minuteStep?: 1 | 5 | 10 | 15 | 30;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  /** popover 內顯示「清除時間」按鈕，把值重設為空字串（""）。預設 false。 */
  clearable?: boolean;
  className?: string;
  id?: string;
}

export function TripTimePicker({
  value,
  onChange,
  minuteStep = 5,
  placeholder = '--:--',
  ariaLabel,
  disabled = false,
  required = false,
  clearable = false,
  className,
  id,
}: TripTimePickerProps) {
  const autoId = useId();
  const triggerId = id ?? `tp-time-${autoId}`;
  const parsed = useMemo(() => parseHHMM(value), [value]);
  const display = parsed ? `${parsed.hh}:${parsed.mm}` : placeholder;
  const isPlaceholder = !parsed;

  return (
    <Popover className={`tp-time-picker ${className ?? ''}`.trim()}>
      {({ close }) => (
        <TimePickerBody
          close={close}
          triggerId={triggerId}
          ariaLabel={ariaLabel}
          required={required}
          disabled={disabled}
          display={display}
          isPlaceholder={isPlaceholder}
          value={value}
          minuteStep={minuteStep}
          onChange={onChange}
          clearable={clearable}
        />
      )}
    </Popover>
  );
}

interface TimePickerBodyProps {
  close: () => void;
  triggerId: string;
  ariaLabel?: string;
  required: boolean;
  disabled: boolean;
  display: string;
  isPlaceholder: boolean;
  value: string;
  minuteStep: number;
  onChange: (value: string) => void;
  clearable: boolean;
}

function TimePickerBody({
  close,
  triggerId,
  ariaLabel,
  required,
  disabled,
  display,
  isPlaceholder,
  value,
  minuteStep,
  onChange,
  clearable,
}: TimePickerBodyProps) {
  return (
    <>
      <style>{TRIP_TIME_PICKER_STYLES}</style>
      <PopoverButton
        id={triggerId}
        as="button"
        type="button"
        className={`tp-time-trigger ${isPlaceholder ? 'is-placeholder' : ''}`}
        aria-label={ariaLabel}
        aria-required={required || undefined}
        disabled={disabled}
      >
        <span className="tp-time-value">{display}</span>
        <svg className="tp-time-chev" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </PopoverButton>
      <PopoverPanel
        anchor={{ to: 'bottom start', gap: 8 }}
        className="tp-time-popover"
      >
        <TripTimeColumns value={value} minuteStep={minuteStep} onPick={(time) => { onChange(time); close(); }} />
        {clearable && !isPlaceholder && (
          <div className="tp-time-footer">
            <button
              type="button"
              className="tp-time-clear"
              onClick={() => { onChange(''); close(); }}
              data-testid="tp-time-clear"
            >
              清除時間
            </button>
          </div>
        )}
      </PopoverPanel>
    </>
  );
}
