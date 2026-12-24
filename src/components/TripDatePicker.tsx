/**
 * TripDatePicker — terracotta-themed date picker (replaces native type="date").
 *
 * Variant B Spacious mockup (44px cell, 20px padding, shadow-lg).
 * Wraps `react-day-picker` and exposes ISO string ("YYYY-MM-DD") I/O so existing
 * callsites that pass strings stay drop-in compatible.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import TripCalendar from './TripCalendar';
import { TRIP_DATE_PICKER_STYLES } from './TripDatePicker.styles';

export interface TripDatePickerProps {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  id?: string;
}

export function TripDatePicker({
  value,
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  placeholder = '選擇日期',
  ariaLabel,
  className,
  id,
}: TripDatePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const autoId = useId();
  const triggerId = id ?? `tp-date-${autoId}`;
  const popoverId = `${triggerId}-popover`;
  const visibleText = value || placeholder;
  const requiredId = `${triggerId}-required`;
  /* WCAG 2.5.3：accessible name 要含可見文字（語音操控說出看得到的字），所以以可見文字開頭、後接欄位名稱。
   * 必填不用 aria-required（button 角色不允許該屬性，axe critical），改用 aria-describedby 指到隱藏的「必填」說明，
   * 螢幕閱讀器仍會讀到，且不污染 accessible name。 */
  const accessibleName = ariaLabel ? `${visibleText}，${ariaLabel}` : undefined;

  const close = useCallback(() => setOpen(false), []);
  const popoverRef = useRef<HTMLDivElement>(null);

  /* owner 2026-07-22「行程航班的月曆會被外框壓住無法看到全部日期」的第二層。
   *
   * 第一層是 .tp-notes-section 的 overflow:hidden 把 popover 裁掉（已移除）。
   * 但 preview 實測發現 popover 底部仍會超出 .app-shell-sheet 的可視區
   * （量到 71px）—— 那層是 overflow:auto 捲得到，可是要使用者自己捲。
   *
   * block:'nearest' 的語意正是「已經看得到就不要動」，所以空間足夠時完全不會
   * 產生多餘捲動（不搶使用者原本的捲動位置），只有真的被切到才補那一段。 */
  useEffect(() => {
    if (!open) return;
    // `?.scrollIntoView?.(` 的第二個 ?. 不是多餘的：jsdom 沒有實作這個方法，
    // 直接呼叫會讓每一個 render 這個元件的測試都爆掉（實測打壞 3 個既有測試）。
    // 捲動是純錦上添花，環境沒有就安靜跳過。
    popoverRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open, close]);

  const handleSelect = (day: string) => {
    onChange(day);
    close();
    triggerRef.current?.focus();
  };

  return (
    <div ref={rootRef} className={`tp-date-picker ${className ?? ''}`.trim()}>
      <style>{TRIP_DATE_PICKER_STYLES}</style>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className={`tp-date-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={accessibleName}
        aria-describedby={required ? requiredId : undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`tp-date-value ${value ? '' : 'is-placeholder'}`}>
          {visibleText}
        </span>
        <svg className="tp-date-chev" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {required && <span id={requiredId} hidden>必填</span>}
      {open && (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label={ariaLabel ?? '選擇日期'}
          className="tp-date-popover"
        >
          <TripCalendar value={value} min={min} max={max} onSelect={handleSelect} />
        </div>
      )}
    </div>
  );
}
