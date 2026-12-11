/**
 * AccessTokensPage — 存取權杖（ADR-0014、#1769；版面為 #1766 owner 簽核的變體 A2）
 *
 * Route: /account/access-tokens/*
 *   /account/access-tokens       列表（每列有到期進度條；剩 7 天內提供「重新建立」）＋撤銷確認＋明文對話框
 *   /account/access-tokens/guide 接入說明（#1778，AccessTokensGuide）；明文對話框的連結以新分頁開啟，不會關掉只顯示一次的明文
 *   /account/access-tokens/new   全頁建立表單（群組 bot 警告：勾了會改動資料的存取範圍就轉紅並點名）
 *     「重新建立」也走這條，以 location.state.recreateFrom（權杖 id）預填同一組名稱／存取範圍／行程範圍，到期重設 30 天；舊的不自動撤銷。
 *
 * 兩條路徑由同一個 Route（/*）承接，切換時元件不重掛：建立成功拿到的明文只存在這個元件的 state，
 * 轉回列表後在對話框顯示一次，按「完成」就丟掉——不寫進 history state、storage 或 URL（重新整理、上一頁都拿不回來）。
 *
 * api 的列表只回有效的權杖（已撤銷、已到期、閒置失效的都不回），所以 A2 原型的「已到期」列在正式頁不會出現。
 * 詞彙依 GLOSSARY「第三方存取」。
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { components } from '../api/schema';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useMyTrips, type MyTrip } from '../hooks/useMyTrips';
import { useSheetBehavior } from '../hooks/useSheetBehavior';
import { typedApi, unwrap } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import {
  ACCESS_SCOPES,
  ACCESS_TOKEN_DEFAULT_DAYS,
  ACCESS_TOKEN_EXPIRY_PRESETS,
  ACCESS_TOKEN_LIMIT,
  ACCESS_TOKEN_MAX_DAYS,
  ACCESS_TOKEN_SOON_DAYS,
  DEFAULT_ACCESS_SCOPES,
  GROUP_WARNING,
  INTERSECTION_NOTE,
  daysUntil,
  expiryDateAfter,
  formatExpiryDate,
  formatLastUsed,
  museBotMcpJson,
  type AccessScope,
} from '../lib/accessTokens';
import { isWriteScope, scopeLabel } from '../lib/accessScopes';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import TitleBarPrimaryAction from '../components/shell/TitleBarPrimaryAction';
import ErrorBanner from '../components/shared/ErrorBanner';
import ConfirmModal from '../components/shared/ConfirmModal';
import Icon from '../components/shared/Icon';
import AccessTokensGuide, { ACCESS_TOKENS_GUIDE_STYLES } from '../components/access-tokens/AccessTokensGuide';

type AccessToken = components['schemas']['Account_AccessToken'];
type AccessTokenCreated = components['schemas']['Account_AccessTokenCreated'];
type TripRange = components['schemas']['Account_TripRange'];

const BASE = '/account/access-tokens';
const GUIDE = `${BASE}/guide`;
const DAY_MS = 24 * 60 * 60 * 1000;
const ROLE_LABEL: Record<NonNullable<MyTrip['role']>, string> = { owner: '擁有者', member: '旅伴（可編輯）', viewer: '旅伴（唯讀）' };

const SCOPED_STYLES = `
.tp-at-shell { min-height: 100%; background: var(--color-secondary); }
.tp-at-inner { max-width: 720px; margin: 0 auto; padding: 16px 16px 120px; }
.tp-at-inner.is-form { max-width: 640px; }
.tp-at-lead { margin: 4px 0 16px; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; max-width: 64ch; }
.tp-at-section { background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); margin-bottom: 16px; }
.tp-at-section-h { display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; border-bottom: 1px solid var(--color-border); }
.tp-at-section-h h2 { margin: 0; font-size: var(--font-size-headline); font-weight: 700; }
.tp-at-count { font-size: var(--font-size-caption2); font-weight: 600; color: var(--color-muted); background: var(--color-tertiary); padding: 2px 8px; border-radius: var(--radius-full); }
body.dark .tp-at-count { color: var(--color-foreground); }
.tp-at-pill { display: inline-flex; align-items: center; background: var(--color-tertiary); color: var(--color-foreground); border-radius: var(--radius-xs); padding: 2px 6px; font-size: var(--font-size-caption2); font-weight: 600; white-space: nowrap; }
.tp-at-pill.is-write { background: var(--color-warning-bg); }
.tp-at-badge-soon { font-size: var(--font-size-caption2); font-weight: 700; padding: 2px 8px; border-radius: var(--radius-full); background: var(--color-warning-bg); color: var(--color-foreground); }

.tp-at-row { display: flex; gap: 16px; align-items: center; padding: 16px 20px; }
.tp-at-row + .tp-at-row { border-top: 1px solid var(--color-border); }
.tp-at-main { flex: 1; min-width: 0; }
.tp-at-name { font-weight: 700; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; overflow-wrap: anywhere; }
.tp-at-pills { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; }
.tp-at-meta { font-size: var(--font-size-caption); color: var(--color-muted); display: flex; gap: 12px; flex-wrap: wrap; }
.tp-at-actions { display: flex; gap: 8px; flex-shrink: 0; }
.tp-at-expiry { display: flex; align-items: center; gap: 10px; margin-top: 8px; font-size: var(--font-size-caption); }
.tp-at-meter { flex: 0 0 120px; height: 6px; border-radius: 3px; background: var(--color-tertiary); overflow: hidden; }
.tp-at-meter span { display: block; height: 100%; background: var(--color-accent-fill); }
.tp-at-meter.is-soon span { background: var(--color-warning); }
.tp-at-expiry-text { color: var(--color-muted); }
.tp-at-expiry-text.is-soon { color: var(--color-foreground); font-weight: 600; }
.tp-at-limit { margin: -8px 4px 16px; font-size: var(--font-size-footnote); color: var(--color-muted); }

.tp-at-empty { text-align: center; padding: 48px 24px; }
.tp-at-empty h3 { margin: 0 0 6px; font-size: var(--font-size-headline); }
.tp-at-empty p { margin: 0 auto 16px; color: var(--color-muted); font-size: var(--font-size-footnote); max-width: 42ch; }
.tp-at-loading { padding: 32px; text-align: center; color: var(--color-muted); }

.tp-at-warn { display: flex; gap: 10px; align-items: flex-start; border-radius: var(--radius-md); padding: 12px 14px; background: var(--color-warning-bg); color: var(--color-foreground); font-size: var(--font-size-footnote); line-height: 1.55; }
.tp-at-warn.is-danger { background: var(--color-destructive-bg); }
.tp-at-warn b { display: block; font-size: var(--font-size-callout); margin-bottom: 2px; }
.tp-at-warn-icon { flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warning); color: #fff; font-weight: 800; font-size: 13px; }
.tp-at-warn.is-danger .tp-at-warn-icon { background: var(--color-destructive); }
.tp-at-from { border-radius: var(--radius-md); padding: 12px 14px; margin-top: 12px; background: var(--color-background); border: 1px solid var(--color-border); font-size: var(--font-size-footnote); line-height: 1.55; }
.tp-at-label { font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-muted); margin: 20px 4px 8px; display: block; }
.tp-at-input { width: 100%; box-sizing: border-box; min-height: 48px; padding: 0 14px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-background); color: var(--color-foreground); font: inherit; font-size: 16px; }
.tp-at-input:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-at-info { font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; margin: 8px 4px 0; }
.tp-at-error { font-size: var(--font-size-footnote); color: var(--color-destructive); margin: 12px 4px 0; }

/* 勾選列：原生 input 透明鋪滿整列（觸控目標＝整列 ≥44px，HIG A1），看得到的方框／圓點是旁邊的 .tp-at-box。 */
.tp-at-check { position: relative; display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; min-height: 52px; box-sizing: border-box; }
.tp-at-check + .tp-at-check { border-top: 1px solid var(--color-border); }
.tp-at-check:first-child { border-radius: var(--radius-lg) var(--radius-lg) 0 0; }
.tp-at-check:last-child { border-radius: 0 0 var(--radius-lg) var(--radius-lg); }
.tp-at-check:focus-within { z-index: 1; background: var(--color-accent-subtle); outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
.tp-at-check input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.tp-at-box { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; margin-top: 1px; border: 2px solid var(--color-muted); border-radius: 6px; color: var(--color-accent-foreground); box-sizing: border-box; }
.tp-at-box svg { width: 14px; height: 14px; visibility: hidden; }
.tp-at-check input:checked + .tp-at-box { background: var(--color-accent-fill); border-color: var(--color-accent-fill); }
.tp-at-check input:checked + .tp-at-box svg { visibility: visible; }
.tp-at-box.is-radio { border-radius: 50%; }
.tp-at-box.is-radio::after { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--color-accent-foreground); visibility: hidden; }
.tp-at-check input:checked + .tp-at-box.is-radio::after { visibility: visible; }
.tp-at-check-name { font-weight: 600; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.tp-at-check-desc { font-size: var(--font-size-footnote); color: var(--color-muted); margin-top: 2px; }
.tp-at-trips { padding: 0 16px 8px 50px; border-top: 1px solid var(--color-border); }
.tp-at-trips .tp-at-check { padding: 10px 0; border-radius: 0; }
.tp-at-trips-empty { padding: 12px 0; font-size: var(--font-size-footnote); color: var(--color-muted); }

.tp-at-seg { display: flex; flex-wrap: wrap; gap: 8px; }
.tp-at-seg button { min-height: 44px; padding: 0 14px; border-radius: var(--radius-full); border: 1px solid var(--color-border); background: var(--color-background); font: inherit; font-size: var(--font-size-footnote); font-weight: 600; color: var(--color-foreground); cursor: pointer; }
.tp-at-seg button[aria-pressed="true"] { background: var(--color-accent-fill); border-color: var(--color-accent-fill); color: var(--color-accent-foreground); }
.tp-at-seg button:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-at-date { margin-top: 12px; max-width: 220px; }

.tp-at-backdrop { position: fixed; inset: 0; z-index: var(--z-modal, 9000); background: rgba(20, 14, 9, 0.42); display: grid; place-items: center; padding: 16px; }
.tp-at-dialog { background: var(--color-background); color: var(--color-foreground); border: 1px solid var(--color-border); border-radius: var(--radius-xl); width: 100%; max-width: 520px; max-height: calc(100dvh - 32px); overflow: auto; padding: 24px; box-shadow: var(--shadow-lg); display: flex; flex-direction: column; gap: 14px; box-sizing: border-box; }
.tp-at-dialog h2 { margin: 0; font-size: var(--font-size-title3); overflow-wrap: anywhere; }
.tp-at-code { display: flex; align-items: center; gap: 8px; background: var(--color-tertiary); border-radius: var(--radius-md); padding: 10px 12px; font-family: 'SF Mono', ui-monospace, monospace; font-size: var(--font-size-footnote); }
.tp-at-code code { flex: 1; min-width: 0; word-break: break-all; }
.tp-at-code pre { flex: 1; min-width: 0; margin: 0; white-space: pre-wrap; word-break: break-all; font: inherit; }
.tp-at-code.is-block { align-items: flex-start; }
.tp-at-code button { flex-shrink: 0; }
.tp-at-sub { font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-muted); margin: 4px 0 6px; }

@media (max-width: 600px) {
  .tp-at-row { flex-direction: column; align-items: stretch; gap: 12px; padding: 14px 16px; }
  .tp-at-actions { justify-content: flex-end; }
  .tp-at-meter { flex: 1 1 auto; }
  .tp-at-code.is-block { flex-direction: column; align-items: stretch; }
}
`;

/* ───────────── 建立表單 ───────────── */

interface Draft { name: string; scopes: AccessScope[]; tripRange: TripRange; days: number; customDate: string | null }

function draftFrom(t: AccessToken | undefined): Draft {
  if (!t) return { name: '', scopes: [...DEFAULT_ACCESS_SCOPES], tripRange: { kind: 'all' }, days: ACCESS_TOKEN_DEFAULT_DAYS, customDate: null };
  return {
    name: t.name,
    scopes: [...t.scopes],
    tripRange: t.tripRange.kind === 'all' ? { kind: 'all' } : { kind: 'selected', tripIds: [...t.tripRange.tripIds] },
    days: ACCESS_TOKEN_DEFAULT_DAYS,
    customDate: null,
  };
}

/** 本地日期 YYYY-MM-DD（<input type="date"> 的值）。 */
function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 自訂日期 → 從今天起的天數（以本地日曆日計，限制在 1–90）。 */
function daysToDate(value: string, now = Date.now()): number {
  const [y, m, d] = value.split('-').map(Number);
  const today = new Date(now);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const end = new Date(y!, (m ?? 1) - 1, d ?? 1).getTime();
  return Math.min(ACCESS_TOKEN_MAX_DAYS, Math.max(1, Math.round((end - start) / DAY_MS)));
}

function GroupWarning({ writeScopes }: { writeScopes: AccessScope[] }) {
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

function CheckRow({ type = 'checkbox', name, checked, onChange, title, desc, extra, testId }: {
  type?: 'checkbox' | 'radio'; name?: string; checked: boolean; onChange: () => void; title: string; desc?: string; extra?: React.ReactNode; testId?: string;
}) {
  return (
    <label className="tp-at-check">
      <input type={type} name={name} checked={checked} onChange={onChange} data-testid={testId} />
      <span className={`tp-at-box${type === 'radio' ? ' is-radio' : ''}`} aria-hidden="true">{type === 'checkbox' && <Icon name="check" />}</span>
      <span>
        <span className="tp-at-check-name">{title}{extra}</span>
        {desc && <span className="tp-at-check-desc" style={{ display: 'block' }}>{desc}</span>}
      </span>
    </label>
  );
}

function CreateForm({ source, trips, onCreated, onCancel }: {
  source: AccessToken | undefined;
  trips: MyTrip[] | undefined;
  onCreated: (result: AccessTokenCreated) => void;
  onCancel: () => void;
}) {
  const [d, setD] = useState<Draft>(() => draftFrom(source));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recreate = source !== undefined;
  const writeScopes = ACCESS_SCOPES.filter((s) => s.write && d.scopes.includes(s.key)).map((s) => s.key);
  const selectedIds = d.tripRange.kind === 'selected' ? d.tripRange.tripIds : [];
  const days = d.customDate ? daysToDate(d.customDate) : d.days;
  const name = d.name.trim();
  const valid = name.length > 0 && d.scopes.length > 0 && (d.tripRange.kind === 'all' || selectedIds.length > 0);
  const now = Date.now();

  const toggleScope = (k: AccessScope) => setD((p) => ({ ...p, scopes: p.scopes.includes(k) ? p.scopes.filter((x) => x !== k) : [...p.scopes, k] }));
  const toggleTrip = (id: string) => setD((p) => {
    const cur = p.tripRange.kind === 'selected' ? p.tripRange.tripIds : [];
    return { ...p, tripRange: { kind: 'selected', tripIds: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] } };
  });

  async function submit() {
    if (busy || !valid) return;
    setBusy(true);
    setError(null);
    try {
      // 存取範圍依固定順序送出（與勾選順序無關）
      const scopes = ACCESS_SCOPES.map((s) => s.key).filter((k) => d.scopes.includes(k));
      const result = unwrap(await typedApi.post('/api/account/access-tokens', {
        body: { name, scopes, tripRange: d.tripRange, expiresInDays: days },
      })) as AccessTokenCreated;
      onCreated(result);
    } catch (err) {
      setError(err instanceof ApiError && (err.code as string) === 'ACCESS_TOKEN_LIMIT_REACHED'
        ? `最多同時有 ${ACCESS_TOKEN_LIMIT} 組存取權杖，請先撤銷不用的再建立。`
        : '無法建立存取權杖，請稍後再試。');
      setBusy(false);
    }
  }

  return (
    <div className="tp-at-shell" data-testid="access-token-create-page">
      <TitleBar
        title={recreate ? '重新建立存取權杖' : '建立存取權杖'}
        back={onCancel}
        actions={<TitleBarPrimaryAction label="建立" icon="plus" busyLabel="建立中…" busy={busy} disabled={!valid} onClick={() => void submit()} testId="access-token-create-submit" />}
      />
      <form className="tp-at-inner is-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void submit(); }} noValidate>
        <GroupWarning writeScopes={writeScopes} />
        {recreate && (
          <p className="tp-at-from" role="note" data-testid="access-token-recreate-note">
            已帶入「{source.name}」的設定，可以先調整再建立。建立後會拿到一組新的存取權杖，要貼回工具裡取代舊的；舊的那組照原本的 {formatExpiryDate(new Date(source.expiresAt))} 到期，確認新的能用後可以先撤銷。
          </p>
        )}
        <label className="tp-at-label" htmlFor="access-token-name">名稱</label>
        <input id="access-token-name" className="tp-at-input" data-testid="access-token-name" placeholder="例如：家族群組 MuseBot" maxLength={50}
          autoComplete="off" value={d.name} onChange={(e) => setD((p) => ({ ...p, name: e.target.value }))} aria-describedby="access-token-name-help" />
        <p id="access-token-name-help" className="tp-at-info">只有你看得到，用來分辨這組權杖給了哪個工具。</p>

        <span className="tp-at-label" id="access-token-scopes-label">存取範圍</span>
        <div className="tp-at-section" role="group" aria-labelledby="access-token-scopes-label">
          {ACCESS_SCOPES.map((s) => (
            <CheckRow key={s.key} checked={d.scopes.includes(s.key)} onChange={() => toggleScope(s.key)} title={s.label} desc={s.desc}
              testId={`access-token-scope-${s.key}`} extra={s.write ? <span className="tp-at-pill is-write">會改動資料</span> : undefined} />
          ))}
        </div>
        <p className="tp-at-info">{INTERSECTION_NOTE}</p>

        <span className="tp-at-label" id="access-token-trips-label">行程範圍</span>
        <div className="tp-at-section" role="radiogroup" aria-labelledby="access-token-trips-label">
          <CheckRow type="radio" name="access-token-trips" checked={d.tripRange.kind === 'all'} onChange={() => setD((p) => ({ ...p, tripRange: { kind: 'all' } }))}
            title="全部行程" desc="包含之後新建或加入的行程（每次請求時即時判定）" testId="access-token-trips-all" />
          <CheckRow type="radio" name="access-token-trips" checked={d.tripRange.kind === 'selected'}
            onChange={() => setD((p) => ({ ...p, tripRange: p.tripRange.kind === 'selected' ? p.tripRange : { kind: 'selected', tripIds: [] } }))}
            title="指定行程" desc="只有勾選的行程；之後新建的行程不會自動加入" testId="access-token-trips-selected" />
          {d.tripRange.kind === 'selected' && (
            <div className="tp-at-trips" role="group" aria-label="要開放的行程">
              {trips === undefined && <div className="tp-at-trips-empty">載入行程中…</div>}
              {trips !== undefined && trips.length === 0 && <div className="tp-at-trips-empty">你還沒有任何行程。</div>}
              {trips?.map((t) => (
                <CheckRow key={t.tripId} checked={selectedIds.includes(t.tripId)} onChange={() => toggleTrip(t.tripId)} title={t.name}
                  desc={t.startDate && t.endDate ? `${t.startDate} – ${t.endDate}` : undefined} testId={`access-token-trip-${t.tripId}`}
                  extra={t.role ? <span className="tp-at-pill">{ROLE_LABEL[t.role]}</span> : undefined} />
              ))}
            </div>
          )}
        </div>

        <span className="tp-at-label" id="access-token-expiry-label">到期</span>
        <div className="tp-at-seg" role="group" aria-labelledby="access-token-expiry-label">
          {ACCESS_TOKEN_EXPIRY_PRESETS.map((n) => (
            <button key={n} type="button" aria-pressed={!d.customDate && d.days === n} data-testid={`access-token-expiry-${n}`}
              onClick={() => setD((p) => ({ ...p, days: n, customDate: null }))}>
              {n} 天{n === ACCESS_TOKEN_DEFAULT_DAYS ? '（預設）' : n === ACCESS_TOKEN_MAX_DAYS ? '（上限）' : ''}
            </button>
          ))}
          <button type="button" aria-pressed={d.customDate !== null} data-testid="access-token-expiry-custom"
            onClick={() => setD((p) => ({ ...p, customDate: p.customDate ?? isoDate(expiryDateAfter(p.days, now)) }))}>
            自訂日期…
          </button>
        </div>
        {d.customDate !== null && (
          <input type="date" className="tp-at-input tp-at-date" aria-label="到期日" data-testid="access-token-expiry-date"
            min={isoDate(expiryDateAfter(1, now))} max={isoDate(expiryDateAfter(ACCESS_TOKEN_MAX_DAYS, now))}
            value={d.customDate} onChange={(e) => { const v = e.target.value; if (v) setD((p) => ({ ...p, customDate: v })); }} />
        )}
        <p className="tp-at-info" data-testid="access-token-expiry-info">
          到期日 {formatExpiryDate(expiryDateAfter(days, now))}。最長 {ACCESS_TOKEN_MAX_DAYS} 天，到期後要重新建立；不提供永不到期。
        </p>
        {error && <p className="tp-at-error" role="alert" data-testid="access-token-create-error">{error}</p>}
        {/* 表單的預設送出鈕：主要動作在標題列（表單外），這顆讓 Enter 鍵可以送出 */}
        <button type="submit" hidden tabIndex={-1} />
      </form>
    </div>
  );
}

/* ───────────── 明文對話框 ───────────── */

function useCopy() {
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

function RevealDialog({ created, onDone }: { created: AccessTokenCreated; onDone: () => void }) {
  const { copy, label, failed } = useCopy();
  /* canDismiss:false：明文只在這裡出現一次，誤按 Escape 就永久遺失，只能按「完成」關閉（同 DeveloperAppNewPage 的 secret）。
     初始焦點留在對話框本身，避免順手的 Enter 在複製前就把它關掉。 */
  const { panelRef, backdropRef, handlePanelKeyDown } = useSheetBehavior(true, onDone, { canDismiss: false });
  const config = museBotMcpJson(created.token);
  return (
    <div ref={backdropRef} className="tp-at-backdrop">
      <div ref={panelRef} tabIndex={-1} className="tp-at-dialog" role="dialog" aria-modal="true" aria-labelledby="access-token-reveal-title"
        onKeyDown={handlePanelKeyDown} data-testid="access-token-reveal">
        <h2 id="access-token-reveal-title">已建立「{created.accessToken.name}」</h2>
        <div className="tp-at-warn">
          <span className="tp-at-warn-icon" aria-hidden="true">!</span>
          <div><b>只會顯示這一次</b>關掉後就看不到了。遺失只能撤銷再建立一組新的。</div>
        </div>
        <div className="tp-at-code">
          <code data-testid="access-token-plaintext">{created.token}</code>
          <button type="button" className="tp-btn" onClick={() => void copy('token', created.token)} data-testid="access-token-copy">{label('token', '複製')}</button>
        </div>
        <div>
          <div className="tp-at-sub">貼進 MuseBot 的 mcp.json</div>
          <div className="tp-at-code is-block">
            <pre data-testid="access-token-mcp-json">{config}</pre>
            <button type="button" className="tp-btn" onClick={() => void copy('config', config)} data-testid="access-token-copy-config">{label('config', '複製設定')}</button>
          </div>
          <p className="tp-at-info" style={{ marginLeft: 0 }}>存取權杖只能用在公開 MCP，不能拿來呼叫 Tripline 其他 API。Claude Code 等其他工具的設定方式見<a href={GUIDE} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }} data-testid="access-token-reveal-guide-link">接入說明（新分頁開啟）</a>。</p>
        </div>
        {failed && <p className="tp-at-error" role="alert" style={{ margin: 0 }}>複製失敗，請選取上方文字手動複製。關掉後就不會再顯示。</p>}
        <button type="button" className="tp-btn tp-btn-primary tp-btn-block" onClick={onDone} data-testid="access-token-reveal-done">我已複製，完成</button>
      </div>
    </div>
  );
}

/* ───────────── 列表 ───────────── */

function TokenRow({ t, tripName, onRecreate, onRevoke }: { t: AccessToken; tripName: (id: string) => string; onRecreate: () => void; onRevoke: () => void }) {
  const now = Date.now();
  const left = Math.max(0, daysUntil(t.expiresAt, now));
  const lifetime = Math.max(1, Math.round((new Date(t.expiresAt).getTime() - new Date(t.createdAt).getTime()) / DAY_MS));
  const soon = left <= ACCESS_TOKEN_SOON_DAYS;
  const pct = Math.max(0, Math.min(100, (left / lifetime) * 100));
  const trips = t.tripRange.kind === 'all' ? '全部行程' : t.tripRange.tripIds.map(tripName).join('、');
  return (
    <div className="tp-at-row" data-testid={`access-token-${t.id}`}>
      <div className="tp-at-main">
        <div className="tp-at-name">{t.name}{soon && <span className="tp-at-badge-soon">剩 {left} 天</span>}</div>
        <div className="tp-at-pills">
          {t.scopes.map((s) => <span key={s} className={`tp-at-pill${isWriteScope(s) ? ' is-write' : ''}`} title={s}>{scopeLabel(s)}</span>)}
        </div>
        <div className="tp-at-meta">
          <span>行程：{trips}</span>
          <span>最後使用：{formatLastUsed(t.lastUsedAt, now)}</span>
          <span>結尾 …{t.tokenHint}</span>
        </div>
        <div className="tp-at-expiry">
          <div className={`tp-at-meter${soon ? ' is-soon' : ''}`} aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
          <span className={`tp-at-expiry-text${soon ? ' is-soon' : ''}`}>還有 {left} 天（{formatExpiryDate(new Date(t.expiresAt))} 到期）</span>
        </div>
      </div>
      <div className="tp-at-actions">
        {soon && (
          <button type="button" className="tp-btn" onClick={onRecreate} aria-label={`用「${t.name}」的設定重新建立`} data-testid={`access-token-recreate-${t.id}`}>重新建立</button>
        )}
        <button type="button" className="tp-btn tp-btn-destructive" onClick={onRevoke} aria-label={`撤銷「${t.name}」`} data-testid={`access-token-revoke-${t.id}`}>撤銷</button>
      </div>
    </div>
  );
}

export default function AccessTokensPage() {
  const { user } = useRequireAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { trips } = useMyTrips(user?.id);
  const [tokens, setTokens] = useState<AccessToken[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** 剛建立的明文：只活在這個 state，按「完成」就清掉。 */
  const [revealed, setRevealed] = useState<AccessTokenCreated | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const subPath = location.pathname.replace(/\/+$/, '');
  const creating = subPath === `${BASE}/new`;
  const guide = subPath === GUIDE;
  const onList = !creating && !guide;
  const recreateFrom = (location.state as { recreateFrom?: unknown } | null)?.recreateFrom;
  const source = typeof recreateFrom === 'string' ? tokens?.find((t) => t.id === recreateFrom) : undefined;

  useEffect(() => {
    if (!user) return;
    let alive = true;
    (async () => {
      try {
        const json = unwrap(await typedApi.get('/api/account/access-tokens'));
        if (alive) setTokens(json.accessTokens);
      } catch {
        if (alive) setLoadError('無法載入存取權杖，請重新整理頁面。');
      }
    })();
    return () => { alive = false; };
  }, [user]);

  const tripName = useMemo(() => {
    const names = new Map((trips ?? []).map((t) => [t.tripId, t.name]));
    return (id: string) => names.get(id) ?? id;
  }, [trips]);

  // api 只回有效的權杖；頁面開著跨過到期時間的列也一併隱藏，和 api 的定義一致。
  const visible = tokens?.filter((t) => daysUntil(t.expiresAt) > 0) ?? null;
  const atLimit = (visible?.length ?? 0) >= ACCESS_TOKEN_LIMIT;

  async function confirmRevoke(id: string) {
    setRevokeError(null);
    setRevokeBusy(true);
    try {
      const result = unwrap(await typedApi.delete('/api/account/access-tokens/{id}', { path: { id } }));
      if (result.ok !== true || result.revokedId !== id) throw new Error('Revoke not confirmed by server');
      setTokens((prev) => prev?.filter((t) => t.id !== id) ?? null);
      setRevokingId(null);
    } catch {
      setRevokeError('撤銷失敗，請重試。');
    } finally {
      setRevokeBusy(false);
    }
  }

  const goCreate = (from?: string) => navigate(`${BASE}/new`, from ? { state: { recreateFrom: from } } : undefined);
  const target = visible?.find((t) => t.id === revokingId);

  if (!user) return null;

  const main = guide ? <AccessTokensGuide onBack={() => navigate(BASE)} /> : creating ? (
    // 重新建立時等列表載入完才掛表單，預填值才會是那組權杖的設定
    typeof recreateFrom === 'string' && tokens === null && !loadError
      ? <div className="tp-at-shell"><TitleBar title="重新建立存取權杖" back={() => navigate(BASE)} /><div className="tp-at-loading">載入中…</div></div>
      : (
        <CreateForm
          key={location.key}
          source={source}
          trips={trips}
          onCancel={() => navigate(BASE)}
          onCreated={(result) => {
            setTokens((prev) => [result.accessToken, ...(prev ?? [])]);
            setRevealed(result);
            // replace：上一頁不會回到已送出的表單
            navigate(BASE, { replace: true });
          }}
        />
      )
  ) : (
    <div className="tp-at-shell" data-testid="access-tokens-page">
      <TitleBar
        title="存取權杖"
        back={() => navigate('/account')}
        actions={visible && visible.length > 0
          ? <TitleBarPrimaryAction label="建立" icon="plus" disabled={atLimit} onClick={() => goCreate()} testId="access-token-new" />
          : undefined}
      />
      <div className="tp-at-inner">
        <p className="tp-at-lead">讓只能帶固定 header 的第三方工具（例如 MuseBot）以你的身分讀寫行程。只能用在公開 MCP。每組最長 {ACCESS_TOKEN_MAX_DAYS} 天就會到期。用 OAuth 登入的工具（例如 Claude）在「已連結的應用程式」管理。<Link to={GUIDE} style={{ color: 'inherit', textDecoration: 'underline' }} data-testid="access-tokens-guide-link">看接入說明</Link></p>
        {loadError && <ErrorBanner message={loadError} testId="access-tokens-error" />}
        {visible === null && !loadError && <div className="tp-at-loading" data-testid="access-tokens-loading">載入中…</div>}
        {visible !== null && visible.length === 0 && (
          <div className="tp-at-section">
            <div className="tp-at-empty" data-testid="access-tokens-empty">
              <h3>還沒有存取權杖</h3>
              <p>建立一組存取權杖，貼進 MuseBot 這類工具的設定，就能讓它讀取你的行程。</p>
              <button type="button" className="tp-btn tp-btn-primary" onClick={() => goCreate()} data-testid="access-token-new-empty">建立存取權杖</button>
            </div>
          </div>
        )}
        {visible !== null && visible.length > 0 && (
          <>
            {atLimit && <p className="tp-at-limit" data-testid="access-tokens-limit">已達上限 {ACCESS_TOKEN_LIMIT} 組，撤銷不用的才能再建立。</p>}
            <div className="tp-at-section">
              <div className="tp-at-section-h"><h2>存取權杖</h2><span className="tp-at-count">{visible.length} 組</span></div>
              {visible.map((t) => (
                <TokenRow key={t.id} t={t} tripName={tripName} onRecreate={() => goCreate(t.id)} onRevoke={() => { setRevokeError(null); setRevokingId(t.id); }} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      <style>{guide ? SCOPED_STYLES + ACCESS_TOKENS_GUIDE_STYLES : SCOPED_STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={true} />} />
      {onList && revealed && <RevealDialog created={revealed} onDone={() => setRevealed(null)} />}
      <ConfirmModal
        open={onList && !!target}
        title={target ? `撤銷「${target.name}」？` : ''}
        message="撤銷後立即失效，用這組存取權杖的工具會馬上無法存取你的行程。這個動作無法復原，要再用只能建立新的。"
        warning={revokeError ?? undefined}
        confirmLabel="撤銷"
        cancelLabel="取消"
        busy={revokeBusy}
        onConfirm={() => { if (revokingId) void confirmRevoke(revokingId); }}
        onCancel={() => { setRevokeError(null); setRevokingId(null); }}
      />
    </>
  );
}
