import { useEffect, useMemo, useRef } from 'react';

import { TRIP_TIME_COLUMNS_STYLES } from './TripTimeColumns.styles';

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));

export function parseHHMM(s: string): { hh: string; mm: string } | null {
  const m = s.match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return { hh: m[1]!, mm: m[2]! };
}

export interface TripTimeColumnsProps {
  value: string;
  minuteStep?: number;
  onPick: (value: string) => void;
}

export default function TripTimeColumns({ value, minuteStep = 5, onPick }: TripTimeColumnsProps) {
  const parsed = useMemo(() => parseHHMM(value), [value]);
  const minutes = useMemo(
    () =>
      Array.from({ length: Math.ceil(60 / minuteStep) }, (_, i) =>
        String(i * minuteStep).padStart(2, '0'),
      ),
    [minuteStep],
  );

  const hourColRef = useRef<HTMLDivElement>(null);
  const minuteColRef = useRef<HTMLDivElement>(null);

  // Scroll selected items into center when the columns appear.
  // headlessui PopoverPanel renders via portal — refs ready after open=true commit
  // but layout/scroll may not be ready in same tick. setTimeout(50ms) waits for
  // popover transition + layout calc + paint. v2.33.23 fix (was rAF, unreliable).
  useEffect(() => {
    const timer = setTimeout(() => {
      const hh = parsed?.hh ?? '12';
      // If existing minute isn't on a step boundary, scroll to nearest cell.
      const mmTarget = parsed?.mm
        ? minutes.reduce((best, m) =>
            Math.abs(Number(m) - Number(parsed.mm)) < Math.abs(Number(best) - Number(parsed.mm))
              ? m
              : best,
          )
        : '00';
      const hourScroll = hourColRef.current?.querySelector<HTMLElement>('.tp-time-col-scroll');
      const minScroll = minuteColRef.current?.querySelector<HTMLElement>('.tp-time-col-scroll');
      const hourBtn = hourColRef.current?.querySelector<HTMLElement>(`[data-h="${hh}"]`);
      const minBtn = minuteColRef.current?.querySelector<HTMLElement>(`[data-m="${mmTarget}"]`);
      // Use parent scrollTop instead of scrollIntoView (which can scroll page too).
      if (hourScroll && hourBtn) {
        hourScroll.scrollTop = hourBtn.offsetTop - hourScroll.clientHeight / 2 + hourBtn.clientHeight / 2;
      }
      if (minScroll && minBtn) {
        minScroll.scrollTop = minBtn.offsetTop - minScroll.clientHeight / 2 + minBtn.clientHeight / 2;
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [parsed, minutes]);

  const column = (label: string, unit: string, ref: React.RefObject<HTMLDivElement | null>, key: 'h' | 'm', items: string[], selected: string | undefined, pick: (item: string) => string) => (
    <div className="tp-time-col" ref={ref} role="group" aria-label={label}>
      <div className="tp-time-col-label">{unit}</div>
      <div className="tp-time-col-scroll">
        {items.map((item) => (
          <button
            key={item}
            {...{ [`data-${key}`]: item }}
            type="button"
            className={`tp-time-cell ${selected === item ? 'is-selected' : ''}`}
            aria-pressed={selected === item}
            onClick={() => onPick(pick(item))}
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="tp-time-cols">
      <style>{TRIP_TIME_COLUMNS_STYLES}</style>
      {column('小時', '時', hourColRef, 'h', HOURS, parsed?.hh, (hh) => `${hh}:${parsed?.mm ?? '00'}`)}
      {column('分鐘', '分', minuteColRef, 'm', minutes, parsed?.mm, (mm) => `${parsed?.hh ?? '12'}:${mm}`)}
    </div>
  );
}
