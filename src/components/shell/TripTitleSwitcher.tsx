/**
 * TripTitleSwitcher — 標題即切換器。
 *
 * owner 2026-07-21：「手機桌機移除切換行程 icon，改為點下行程名稱後切換，
 * 行程名稱後面接一個 V 符號」。行程頁、地圖與分帳共用；點了打開「切換行程」視窗。
 */
import { useState, type ReactNode } from 'react';
import FormSheet from '../form/FormSheet';
import { FormGroup } from '../form/FormRows';
import Icon from '../shared/Icon';
import SearchField from '../shared/SearchField';
import { tripDateRange } from '../../lib/tripDateText';
import { countryName, tripCountryCodes } from '../../lib/tripCountries';

export interface TripTitleSwitcherItem {
  tripId: string;
  name?: string;
  title?: string | null;
  countries?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  updatedAt?: string;
  role?: string;
}

export interface TripTitleSwitcherProps {
  /** 目前顯示的標題文字（通常是 activeTrip 的 title/name）。 */
  label: ReactNode;
  /** 可切換的行程。少於 2 筆時不顯示 chevron —— 沒得換就別給可點的暗示。 */
  trips: TripTitleSwitcherItem[];
  activeTripId: string | null;
  onPick: (tripId: string) => void;
  /** data-testid 前綴，讓各頁的測試能各自定位（chat / map / trips）。 */
  testIdPrefix: string;
}

const countryNames = (trip: TripTitleSwitcherItem) => tripCountryCodes(trip.countries).map(countryName).join('、');

function tripMeta(trip: TripTitleSwitcherItem): string {
  return [tripDateRange(trip.startDate, trip.endDate), trip.role && (trip.role === 'owner' ? '我的' : '共編')].filter(Boolean).join(' · ');
}

function TripPickerSheet({ trips, activeTripId, onPick, onClose, testIdPrefix }: Omit<TripTitleSwitcherProps, 'label'> & { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const recent = [...trips].sort((a, b) =>
    Number(b.tripId === activeTripId) - Number(a.tripId === activeTripId) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  const shown = recent.filter((t) => `${t.title ?? ''} ${t.name ?? ''} ${countryNames(t)}`.toLowerCase().includes(q));
  return (
    <FormSheet title="切換行程" testId={`${testIdPrefix}-trip-picker`} onClose={onClose} closeAt="start">
      <SearchField className="tp-trip-pick-search" label="搜尋行程" value={query} onChange={setQuery} data-testid={`${testIdPrefix}-trip-search`} />
      {shown.length === 0 ? <p className="tp-trip-pick-empty" role="status">找不到行程</p> : (
        <FormGroup title={q ? '搜尋結果' : '最近的行程'}>
          {shown.map((t) => {
            const active = t.tripId === activeTripId;
            const meta = tripMeta(t);
            return (
              <button
                key={t.tripId}
                type="button"
                className="tp-form-line"
                aria-current={active || undefined}
                onClick={() => { onClose(); if (!active) onPick(t.tripId); }}
                data-testid={`${testIdPrefix}-trip-pick-${t.tripId}`}
              >
                <span className="tp-trip-pick-icon" aria-hidden="true"><Icon name="nav-suitcase" /></span>
                <span className="tp-form-line-label"><strong>{t.title || t.name || t.tripId}</strong>{meta && <small>{meta}</small>}</span>
                {active && <span className="tp-trip-pick-check" aria-hidden="true"><Icon name="check" /></span>}
              </button>
            );
          })}
        </FormGroup>
      )}
    </FormSheet>
  );
}

export default function TripTitleSwitcher({ label, trips, activeTripId, onPick, testIdPrefix }: TripTitleSwitcherProps) {
  const [open, setOpen] = useState(false);

  // 只有一個行程就沒有「切換」可言 —— 顯示純文字，不給可點的假象。
  if (trips.length <= 1) return <>{label}</>;

  return (
    <div className="tp-titlebar-trip-title-wrap">
      <button
        type="button"
        className="tp-titlebar-trip-title"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid={`${testIdPrefix}-trip-title`}
      >
        <span className="tp-titlebar-trip-title-text">{label}</span>
        {/* 用 SVG 而非「▾」字元：字元的字級與基線隨字體變動，跨平台對不齊。 */}
        <svg className="tp-titlebar-trip-title-chevron" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && <TripPickerSheet trips={trips} activeTripId={activeTripId} onPick={onPick} onClose={() => setOpen(false)} testIdPrefix={testIdPrefix} />}
    </div>
  );
}
