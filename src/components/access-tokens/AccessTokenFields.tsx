import { useState } from 'react';
import type { components } from '../../api/schema';
import type { MyTrip } from '../../hooks/useMyTrips';
import {
  ACCESS_TOKEN_DEFAULT_DAYS,
  ACCESS_TOKEN_EXPIRY_PRESETS,
  ACCESS_TOKEN_MAX_DAYS,
  DAY_MS,
  GROUP_WARNING,
  expiryDateAfter,
  formatExpiryDate,
  formatLocalDate,
} from '../../lib/accessTokens';
import { ACCESS_SCOPES, ACCESS_SCOPE_OPTIONS, INTERSECTION_NOTE, TRIP_ROLE_LABEL, isWriteScope, scopeLabel, type AccessScope } from '../../lib/accessScopes';
import CheckRow from '../shared/CheckRow';

type TripRange = components['schemas']['Account_TripRange'];

export interface ExpiryChoice { days: number; customDate: string | null }

/** 自訂日期 → 從今天起的天數（以本地日曆日計，限制在 1–90）。 */
export function daysToDate(value: string, now = Date.now()): number {
  const [y, m, d] = value.split('-').map(Number);
  const today = new Date(now);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const end = new Date(y!, (m ?? 1) - 1, d ?? 1).getTime();
  return Math.min(ACCESS_TOKEN_MAX_DAYS, Math.max(1, Math.round((end - start) / DAY_MS)));
}

export function expiryDays(e: ExpiryChoice): number {
  return e.customDate ? daysToDate(e.customDate) : e.days;
}

export function writeScopesOf(scopes: readonly AccessScope[]): AccessScope[] {
  return ACCESS_SCOPES.filter((s) => isWriteScope(s) && scopes.includes(s));
}

export function GroupWarning({ writeScopes }: { writeScopes: AccessScope[] }) {
  const danger = writeScopes.length > 0;
  return (
    <div className={`tp-at-warn${danger ? ' is-danger' : ''}`} role={danger ? 'alert' : 'note'} data-testid="access-token-group-warning" data-danger={danger}>
      <span className="tp-at-warn-icon" aria-hidden="true">!</span>
      <div>
        <b>{GROUP_WARNING}</b>
        {danger
          ? <>你勾了會改動資料的存取範圍（{writeScopes.map((s) => `「${scopeLabel(s)}」`).join('')}）。群組裡任何人都能透過 bot 用你的身分改動你的行程。給群組 bot 用時，請只勾「查看行程」。</>
          : '群組裡任何人都能透過 bot 用你的身分讀你的行程。給群組 bot 用時，建議只勾「查看行程」。'}
      </div>
    </div>
  );
}

export function ScopeFields({ scopes, onToggle, labelledBy }: { scopes: readonly AccessScope[]; onToggle: (k: AccessScope) => void; labelledBy: string }) {
  return (
    <>
      <div className="tp-at-section" role="group" aria-labelledby={labelledBy}>
        {ACCESS_SCOPE_OPTIONS.map((s) => (
          <CheckRow key={s.key} checked={scopes.includes(s.key)} onChange={() => onToggle(s.key)} title={s.label} desc={s.desc}
            inputTestId={`access-token-scope-${s.key}`} extra={s.write ? <span className="tp-at-pill is-write">會改動資料</span> : undefined} />
        ))}
      </div>
      <p className="tp-at-info">{INTERSECTION_NOTE}</p>
    </>
  );
}

export function TripRangeFields({ tripRange, trips, onChange, labelledBy }: {
  tripRange: TripRange;
  trips: MyTrip[] | undefined;
  onChange: (next: TripRange) => void;
  labelledBy: string;
}) {
  const selectedIds = tripRange.kind === 'selected' ? tripRange.tripIds : [];
  const toggleTrip = (id: string) => onChange({ kind: 'selected', tripIds: selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id] });
  return (
    <div className="tp-at-section" role="radiogroup" aria-labelledby={labelledBy}>
      <CheckRow type="radio" name="access-token-trips" checked={tripRange.kind === 'all'} onChange={() => onChange({ kind: 'all' })}
        title="全部行程" desc="包含之後新建或加入的行程（每次請求時即時判定）" inputTestId="access-token-trips-all" />
      <CheckRow type="radio" name="access-token-trips" checked={tripRange.kind === 'selected'}
        onChange={() => onChange(tripRange.kind === 'selected' ? tripRange : { kind: 'selected', tripIds: [] })}
        title="指定行程" desc="只有勾選的行程；之後新建的行程不會自動加入" inputTestId="access-token-trips-selected" />
      {tripRange.kind === 'selected' && (
        <div className="tp-at-trips" role="group" aria-label="要開放的行程">
          {trips === undefined && <div className="tp-at-trips-empty">載入行程中…</div>}
          {trips !== undefined && trips.length === 0 && <div className="tp-at-trips-empty">你還沒有任何行程。</div>}
          {trips?.map((t) => (
            <CheckRow key={t.tripId} checked={selectedIds.includes(t.tripId)} onChange={() => toggleTrip(t.tripId)} title={t.name}
              desc={t.startDate && t.endDate ? `${t.startDate} – ${t.endDate}` : undefined} inputTestId={`access-token-trip-${t.tripId}`}
              extra={t.role ? <span className="tp-at-pill">{TRIP_ROLE_LABEL[t.role]}</span> : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}

export function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <>
      <label className="tp-at-label" htmlFor="access-token-name">名稱</label>
      <input id="access-token-name" className="tp-at-input" data-testid="access-token-name" placeholder="例如：家族群組 MuseBot" maxLength={50}
        autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} aria-describedby="access-token-name-help" />
      <p id="access-token-name-help" className="tp-at-info">只有你看得到，用來分辨這組權杖給了哪個工具。</p>
    </>
  );
}

export function ExpiryFields({ value, onChange, now = Date.now() }: { value: ExpiryChoice; onChange: (v: ExpiryChoice) => void; now?: number }) {
  const days = expiryDays(value);
  return (
    <>
      <span className="tp-at-label" id="access-token-expiry-label">到期</span>
      <div className="tp-at-seg" role="group" aria-labelledby="access-token-expiry-label">
        {ACCESS_TOKEN_EXPIRY_PRESETS.map((n) => (
          <button key={n} type="button" aria-pressed={!value.customDate && value.days === n} data-testid={`access-token-expiry-${n}`}
            onClick={() => onChange({ days: n, customDate: null })}>
            {n} 天{n === ACCESS_TOKEN_DEFAULT_DAYS ? '（預設）' : n === ACCESS_TOKEN_MAX_DAYS ? '（上限）' : ''}
          </button>
        ))}
        <button type="button" aria-pressed={value.customDate !== null} data-testid="access-token-expiry-custom"
          onClick={() => onChange({ ...value, customDate: value.customDate ?? formatLocalDate(expiryDateAfter(value.days, now), '-') })}>
          自訂日期…
        </button>
      </div>
      {value.customDate !== null && (
        <input type="date" className="tp-at-input tp-at-date" aria-label="到期日" data-testid="access-token-expiry-date"
          min={formatLocalDate(expiryDateAfter(1, now), '-')} max={formatLocalDate(expiryDateAfter(ACCESS_TOKEN_MAX_DAYS, now), '-')}
          value={value.customDate} onChange={(e) => { const v = e.target.value; if (v) onChange({ ...value, customDate: v }); }} />
      )}
      <p className="tp-at-info" data-testid="access-token-expiry-info">
        到期日 {formatExpiryDate(expiryDateAfter(days, now))}。最長 {ACCESS_TOKEN_MAX_DAYS} 天，到期後要重新建立；不提供永不到期。
      </p>
    </>
  );
}

export function useCopy() {
  const [copied, setCopied] = useState<{ key: string; ok: boolean } | null>(null);
  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ key, ok: true });
    } catch {
      setCopied({ key, ok: false });
    }
  }
  const label = (key: string, idle: string) => (copied?.key === key ? (copied.ok ? '已複製' : '複製失敗') : idle);
  return { copy, label, failed: copied?.ok === false };
}
