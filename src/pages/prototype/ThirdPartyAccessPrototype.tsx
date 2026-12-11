/**
 * PROTOTYPE（拋棄式，不進 master）— 第三方存取三個新畫面的變體（#1766，ADR-0014）。
 *
 * 問題：「存取權杖」頁、「已連結的應用」頁、OAuth 同意頁該長什麼樣？（AGENTS.md Mockup-first hard gate）
 * 路由：/prototype/third-party-access?screen=tokens|apps|consent&variant=A|B|C&state=…
 *   tokens  — 存取權杖（variant=A2 為 owner 採用案：A 為主＋C 的到期提示／重新建立＋寫入轉紅警告）：列表、建立（群組 bot 警告、存取範圍預設只勾 trips:read、行程範圍、到期 30 天／上限 90 天）、明文只顯示一次、撤銷
 *   apps    — 已連結的應用：MCP OAuth client 的存取範圍與行程範圍、撤銷
 *   consent — OAuth 同意頁：勾存取範圍與行程範圍
 * 切換：底部切換列或 ← →；?bar=0 隱藏切換列（截圖用）。
 * 啟動：npm run prototype:third-party-access（只需 vite，不需 wrangler／登入）。
 * 全部是 stub：靜態資料，不呼叫任何 API、不改任何資料；路由只在 DEV 掛載。
 * 詞彙依 GLOSSARY「第三方存取」：存取權杖、已連結的應用、存取範圍、行程範圍、公開 MCP。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AppShell from '../../components/shell/AppShell';
import TitleBar from '../../components/shell/TitleBar';
import TitleBarPrimaryAction from '../../components/shell/TitleBarPrimaryAction';
import DesktopSidebar from '../../components/shell/DesktopSidebar';
import GlobalBottomNav from '../../components/shell/GlobalBottomNav';
import ConfirmModal from '../../components/shared/ConfirmModal';
import type { MyTrip } from '../../hooks/useMyTrips';

/* ───────────── 靜態資料 ───────────── */

type ScopeKey = 'trips:read' | 'trips:write' | 'trips:delete' | 'trips:manage' | 'favorites:read' | 'favorites:write';
const SCOPES: { key: ScopeKey; name: string; desc: string; write: boolean; group: '行程' | '收藏' }[] = [
  { key: 'trips:read', name: '查看行程', desc: '讀取行程、景點與筆記', write: false, group: '行程' },
  { key: 'trips:write', name: '修改行程', desc: '新增、編輯、移動景點與行程內容', write: true, group: '行程' },
  { key: 'trips:delete', name: '刪除行程', desc: '刪除景點與整個行程', write: true, group: '行程' },
  { key: 'trips:manage', name: '管理行程', desc: '成員、分享與行程設定（文案待定）', write: true, group: '行程' },
  { key: 'favorites:read', name: '查看收藏', desc: '讀取你收藏的地點', write: false, group: '收藏' },
  { key: 'favorites:write', name: '修改收藏', desc: '新增、移除收藏', write: true, group: '收藏' },
];
const SCOPE = Object.fromEntries(SCOPES.map((s) => [s.key, s])) as Record<ScopeKey, (typeof SCOPES)[number]>;

const ROLE_LABEL = { owner: '擁有者', member: '旅伴（可編輯）', viewer: '旅伴（唯讀）' } as const;
const TRIPS: MyTrip[] = [
  { tripId: 'okinawa-2026', name: '沖繩五日', startDate: '2026-12-24', endDate: '2026-12-28', role: 'owner', countries: 'JP' },
  { tripId: 'kyoto-2026', name: '京都賞楓', startDate: '2026-11-20', endDate: '2026-11-24', role: 'member', countries: 'JP' },
  { tripId: 'seoul-2027', name: '首爾週末', startDate: '2027-01-16', endDate: '2027-01-18', role: 'viewer', countries: 'KR' },
  { tripId: 'hokkaido-2027', name: '北海道滑雪', startDate: '2027-02-05', endDate: '2027-02-10', role: 'owner', countries: 'JP' },
];
const tripName = (id: string) => TRIPS.find((t) => t.tripId === id)?.name ?? id;

type TripScope = 'all' | string[];
interface Token { id: string; name: string; scopes: ScopeKey[]; trips: TripScope; created: string; expires: string; daysLeft: number; lastUsed: string }
const TOKENS: Token[] = [
  { id: 't1', name: '家族群組 MuseBot', scopes: ['trips:read'], trips: 'all', created: '2026/12/09', expires: '2027/01/08', daysLeft: 28, lastUsed: '2 小時前' },
  { id: 't2', name: '我的 MuseBot', scopes: ['trips:read', 'trips:write', 'favorites:read'], trips: ['okinawa-2026', 'kyoto-2026'], created: '2026/11/18', expires: '2026/12/18', daysLeft: 7, lastUsed: '昨天' },
  { id: 't3', name: '舊筆電腳本', scopes: ['trips:read'], trips: 'all', created: '2026/10/31', expires: '2026/11/30', daysLeft: -11, lastUsed: '從未使用' },
];
interface App { id: string; name: string; desc: string; scopes: ScopeKey[]; trips: TripScope; granted: string; lastUsed: string }
const APPS: App[] = [
  { id: 'claude', name: 'Claude', desc: 'claude.ai 連接器', scopes: ['trips:read', 'trips:write', 'favorites:read'], trips: 'all', granted: '2026/12/02', lastUsed: '10 分鐘前' },
  { id: 'inspector', name: 'MCP Inspector', desc: '開發工具', scopes: ['trips:read'], trips: ['seoul-2027'], granted: '2026/12/10', lastUsed: '昨天' },
];
const PLAINTEXT = 'tpat_7Qm2xK9vR4nL8wB3sJ6hF1dY5cT0pZaEuG';
const MCP_URL = 'https://trip-planner-api.<帳號>.workers.dev/mcp';
const EXPIRY_OPTIONS = [
  { days: 7, date: '2026/12/18' },
  { days: 30, date: '2027/01/10' },
  { days: 60, date: '2027/02/09' },
  { days: 90, date: '2027/03/11' },
];
const GROUP_WARNING = '填進群組 bot，等於讓群組成員使用你的權限';
const INTERSECTION_NOTE = '實際能做的事是存取範圍與你在該行程的角色取交集：你是唯讀旅伴的行程，勾了「修改行程」也改不了。改密碼、刪帳號、管理憑證不在任何存取範圍內。';

const tripScopeText = (t: TripScope) => (t === 'all' ? '全部行程' : t.map(tripName).join('、'));

/* ───────────── 共用小元件（只放 pill／欄位等小零件，不共用版面） ───────────── */

const STYLES = `
.tpa-page { background: var(--color-secondary); min-height: calc(100dvh - 64px); padding: 16px 0 120px; }
.tpa-inner { max-width: 1040px; margin: 0 auto; padding: 0 16px; }
@media (min-width: 1024px) { .tpa-inner { padding: 0 24px; } }
.tpa-lead { margin: 4px 0 16px; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; max-width: 64ch; }
.tpa-pill { display: inline-flex; align-items: center; gap: 4px; background: var(--color-tertiary); color: var(--color-foreground); border-radius: var(--radius-xs); padding: 2px 6px; font-size: var(--font-size-caption2); font-weight: 600; white-space: nowrap; }
.tpa-pill.write { background: var(--color-warning-bg); }
.tpa-pill.mono { font-family: 'SF Mono', ui-monospace, monospace; font-weight: 500; }
.tpa-muted { color: var(--color-muted); }
.tpa-section { background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); overflow: hidden; margin-bottom: 16px; }
.tpa-section-h { display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; border-bottom: 1px solid var(--color-border); }
.tpa-section-h h2 { margin: 0; font-size: var(--font-size-headline); font-weight: 700; }
.tpa-count { font-size: var(--font-size-caption2); font-weight: 600; background: var(--color-tertiary); padding: 2px 8px; border-radius: var(--radius-full); }
.tpa-warn { display: flex; gap: 10px; align-items: flex-start; border-radius: var(--radius-md); padding: 12px 14px; background: var(--color-warning-bg); color: var(--color-foreground); font-size: var(--font-size-footnote); line-height: 1.55; }
.tpa-warn.danger { background: var(--color-destructive-bg); }
.tpa-warn b { display: block; font-size: var(--font-size-callout); margin-bottom: 2px; }
.tpa-warn-icon { flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warning); color: #fff; font-weight: 800; font-size: 13px; }
.tpa-warn.danger .tpa-warn-icon { background: var(--color-destructive); }
.tpa-info { font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; margin: 8px 0 0; }
.tpa-check { display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; min-height: 52px; cursor: pointer; }
.tpa-check + .tpa-check { border-top: 1px solid var(--color-border); }
.tpa-check input { width: 20px; height: 20px; margin: 2px 0 0; accent-color: var(--color-accent-fill); flex-shrink: 0; }
.tpa-check-name { font-weight: 600; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.tpa-check-desc { font-size: var(--font-size-footnote); color: var(--color-muted); margin-top: 2px; }
.tpa-field-label { font-size: var(--font-size-label); font-weight: 700; color: var(--color-muted); text-transform: none; margin: 20px 4px 8px; display: block; }
.tpa-seg { display: flex; flex-wrap: wrap; gap: 8px; }
.tpa-seg button { min-height: 44px; padding: 0 14px; border-radius: var(--radius-full); border: 1px solid var(--color-border); background: var(--color-background); font: inherit; font-size: var(--font-size-footnote); font-weight: 600; color: var(--color-foreground); cursor: pointer; }
.tpa-seg button[aria-pressed="true"] { background: var(--color-accent-fill); border-color: var(--color-accent-fill); color: var(--color-accent-foreground); }
.tpa-code { display: flex; align-items: center; gap: 8px; background: var(--color-tertiary); border-radius: var(--radius-md); padding: 10px 12px; font-family: 'SF Mono', ui-monospace, monospace; font-size: var(--font-size-footnote); word-break: break-all; }
.tpa-code code { flex: 1; min-width: 0; }
.tpa-badge-exp { font-size: var(--font-size-caption2); font-weight: 700; padding: 2px 8px; border-radius: var(--radius-full); background: var(--color-destructive-bg); color: var(--color-foreground); }
.tpa-badge-soon { font-size: var(--font-size-caption2); font-weight: 700; padding: 2px 8px; border-radius: var(--radius-full); background: var(--color-warning-bg); color: var(--color-foreground); }
.tpa-stub { border: 1px dashed var(--color-border); border-radius: var(--radius-lg); padding: 14px 16px; color: var(--color-muted); font-size: var(--font-size-footnote); margin-bottom: 16px; background: var(--color-background); }
.tpa-overlay { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: grid; place-items: center; z-index: 900; padding: 16px; }
.tpa-dialog { background: var(--color-background); border-radius: 20px; width: 100%; max-width: 520px; max-height: calc(100dvh - 32px); overflow: auto; padding: 24px; box-shadow: 0 24px 64px rgba(0,0,0,.3); display: flex; flex-direction: column; gap: 14px; }
.tpa-dialog h2 { margin: 0; font-size: var(--font-size-title3); }
.tpa-empty { text-align: center; padding: 48px 24px; }
.tpa-empty h3 { margin: 0 0 6px; font-size: var(--font-size-headline); }
.tpa-empty p { margin: 0 auto 16px; color: var(--color-muted); font-size: var(--font-size-footnote); max-width: 42ch; }
`;

function ScopePills({ scopes, max }: { scopes: ScopeKey[]; max?: number }) {
  const shown = max ? scopes.slice(0, max) : scopes;
  return (
    <>
      {shown.map((s) => <span key={s} className={`tpa-pill${SCOPE[s].write ? ' write' : ''}`} title={s}>{SCOPE[s].name}</span>)}
      {max && scopes.length > max && <span className="tpa-pill">+{scopes.length - max}</span>}
    </>
  );
}

function ExpiryBadge({ t }: { t: Token }) {
  if (t.daysLeft < 0) return <span className="tpa-badge-exp">已到期</span>;
  if (t.daysLeft <= 7) return <span className="tpa-badge-soon">剩 {t.daysLeft} 天</span>;
  return null;
}

function GroupWarning({ danger, compact }: { danger?: boolean; compact?: boolean }) {
  return (
    <div className={`tpa-warn${danger ? ' danger' : ''}`} role={danger ? 'alert' : 'note'}>
      <span className="tpa-warn-icon" aria-hidden="true">!</span>
      <div>
        <b>{GROUP_WARNING}</b>
        {compact ? '建議只勾「查看行程」。' : '群組裡任何人都能透過 bot 用你的身分讀（勾了寫入就能改）你的行程。給群組 bot 用時，建議只勾「查看行程」。'}
        {danger && <> 你勾了會改動資料的存取範圍。</>}
      </div>
    </div>
  );
}

/** 建立表單的狀態（各變體共用同一份 in-memory state，版面各自決定）。 */
interface Draft { name: string; scopes: ScopeKey[]; trips: TripScope; days: number }
const DEFAULT_DRAFT: Draft = { name: '', scopes: ['trips:read'], trips: 'all', days: 30 };
const WRITE_DRAFT: Draft = { name: '家族群組 MuseBot', scopes: ['trips:read', 'trips:write'], trips: ['okinawa-2026', 'seoul-2027'], days: 30 };
function useDraft(initial: Draft) {
  const [d, setD] = useState<Draft>(initial);
  const toggleScope = (k: ScopeKey) => setD((p) => ({ ...p, scopes: p.scopes.includes(k) ? p.scopes.filter((x) => x !== k) : [...p.scopes, k] }));
  const toggleTrip = (id: string) => setD((p) => {
    const cur = p.trips === 'all' ? [] : p.trips;
    return { ...p, trips: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
  });
  return { d, setD, toggleScope, toggleTrip, hasWrite: d.scopes.some((s) => SCOPE[s].write) };
}

function TripRadio({ d, setD, toggleTrip, prefix }: { d: Draft; setD: (f: (p: Draft) => Draft) => void; toggleTrip: (id: string) => void; prefix: string }) {
  return (
    <div className="tpa-section" role="radiogroup" aria-label="行程範圍">
      <label className="tpa-check">
        <input type="radio" name={`${prefix}-trips`} checked={d.trips === 'all'} onChange={() => setD((p) => ({ ...p, trips: 'all' }))} />
        <div><div className="tpa-check-name">全部行程</div><div className="tpa-check-desc">包含之後新建或加入的行程（每次請求時即時判定）</div></div>
      </label>
      <label className="tpa-check">
        <input type="radio" name={`${prefix}-trips`} checked={d.trips !== 'all'} onChange={() => setD((p) => ({ ...p, trips: p.trips === 'all' ? [] : p.trips }))} />
        <div><div className="tpa-check-name">指定行程</div><div className="tpa-check-desc">只有勾選的行程；之後新建的行程不會自動加入</div></div>
      </label>
      {d.trips !== 'all' && (
        <div style={{ padding: '0 16px 8px 48px' }}>
          {TRIPS.map((t) => (
            <label key={t.tripId} className="tpa-check" style={{ padding: '10px 0' }}>
              <input type="checkbox" checked={(d.trips as string[]).includes(t.tripId)} onChange={() => toggleTrip(t.tripId)} />
              <div><div className="tpa-check-name">{t.name} <span className="tpa-pill">{ROLE_LABEL[t.role!]}</span></div><div className="tpa-check-desc">{t.startDate} – {t.endDate}</div></div>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function ExpiryPicker({ d, setD }: { d: Draft; setD: (f: (p: Draft) => Draft) => void }) {
  const cur = EXPIRY_OPTIONS.find((o) => o.days === d.days);
  return (
    <>
      <div className="tpa-seg" role="group" aria-label="到期">
        {EXPIRY_OPTIONS.map((o) => (
          <button key={o.days} type="button" aria-pressed={d.days === o.days} onClick={() => setD((p) => ({ ...p, days: o.days }))}>
            {o.days} 天{o.days === 30 ? '（預設）' : o.days === 90 ? '（上限）' : ''}
          </button>
        ))}
        <button type="button" aria-pressed={false}>自訂日期…</button>
      </div>
      <p className="tpa-info">到期日 {cur?.date}。最長 90 天，到期後要重新建立；不提供永不到期。</p>
    </>
  );
}

function RevealBody({ withSetup }: { withSetup?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <div className="tpa-warn">
        <span className="tpa-warn-icon" aria-hidden="true">!</span>
        <div><b>只會顯示這一次</b>關掉後就看不到了。遺失只能撤銷再建立一組新的。</div>
      </div>
      <div className="tpa-code">
        <code data-testid="proto-plaintext">{PLAINTEXT}</code>
        <button type="button" className="tp-btn" onClick={() => setCopied(true)}>{copied ? '已複製' : '複製'}</button>
      </div>
      {withSetup && (
        <div>
          <div className="tpa-field-label" style={{ margin: '4px 0 6px' }}>貼進第三方工具（以 MuseBot 為例）</div>
          <div className="tpa-code" style={{ whiteSpace: 'pre-wrap' }}><code>{`MCP 網址：${MCP_URL}\nHeader：Authorization: Bearer ${PLAINTEXT.slice(0, 10)}…`}</code></div>
          <p className="tpa-info">存取權杖只能用在公開 MCP，不能拿來呼叫 Tripline 其他 API。</p>
        </div>
      )}
    </>
  );
}

/* 共用 shell：存取權杖、已連結的應用都放在帳號設定底下，掛真的 sidebar／bottom nav（stub 資料）。 */
function SettingsShell({ title, back, actions, children }: { title: string; back: () => void; actions?: ReactNode; children: ReactNode }) {
  return (
    <AppShell
      sidebar={<DesktopSidebar user={{ name: '小雷', email: 'ray@example.com' }} trips={TRIPS} tripsStatus="ready" activeTripId={null} />}
      bottomNav={<GlobalBottomNav authed />}
      main={<div><TitleBar title={title} back={back} actions={actions} />{children}</div>}
    />
  );
}

/* ═════════════ 存取權杖 ═════════════ */

type TokenState = 'list' | 'empty' | 'create' | 'create-write' | 'reveal' | 'revoke' | 'recreate';
interface ScreenProps<S extends string> { state: S; go: (s: S) => void; back: () => void; step: number }

function RevokeTokenModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <ConfirmModal
      open={open}
      title="撤銷「我的 MuseBot」？"
      message="撤銷後立即失效，用這組存取權杖的工具會馬上無法存取你的行程。這個動作無法復原，要再用只能建立新的。"
      confirmLabel="撤銷"
      onConfirm={onClose}
      onCancel={onClose}
    />
  );
}

/* ── A：設定列清單＋全頁建立表單＋明文對話框（最貼近現有「已連結的應用」與開發者 App 頁） ── */
function TokensA({ state, go, back }: ScreenProps<TokenState>) {
  const draft = useDraft(state === 'create-write' ? WRITE_DRAFT : DEFAULT_DRAFT);
  if (state === 'create' || state === 'create-write') {
    const { d, setD, toggleScope, hasWrite } = draft;
    return (
      <SettingsShell title="建立存取權杖" back={() => go('list')} actions={<TitleBarPrimaryAction label="建立" icon="plus" onClick={() => go('reveal')} disabled={!d.name || d.scopes.length === 0} />}>
        <div className="tpa-page"><div className="tpa-inner" style={{ maxWidth: 640 }}>
          <GroupWarning danger={hasWrite} />
          <label className="tpa-field-label" htmlFor="a-name">名稱</label>
          <input id="a-name" className="tp-input-long" placeholder="例如：家族群組 MuseBot" value={d.name} onChange={(e) => setD((p) => ({ ...p, name: e.target.value }))} />
          <p className="tpa-info">只有你看得到，用來分辨這組權杖給了哪個工具。</p>
          <span className="tpa-field-label">存取範圍</span>
          <div className="tpa-section">
            {SCOPES.map((s) => (
              <label key={s.key} className="tpa-check">
                <input type="checkbox" checked={d.scopes.includes(s.key)} onChange={() => toggleScope(s.key)} />
                <div><div className="tpa-check-name">{s.name}{s.write && <span className="tpa-pill write">會改動資料</span>}</div><div className="tpa-check-desc">{s.desc}</div></div>
              </label>
            ))}
          </div>
          <p className="tpa-info">{INTERSECTION_NOTE}</p>
          <span className="tpa-field-label">行程範圍</span>
          <TripRadio {...draft} prefix="a" />
          <span className="tpa-field-label">到期</span>
          <ExpiryPicker d={d} setD={setD} />
        </div></div>
      </SettingsShell>
    );
  }
  const list = state === 'empty' ? [] : TOKENS;
  return (
    <SettingsShell title="存取權杖" back={back} actions={list.length > 0 ? <TitleBarPrimaryAction label="建立" icon="plus" onClick={() => go('create')} /> : undefined}>
      <div className="tpa-page"><div className="tpa-inner" style={{ maxWidth: 720 }}>
        <p className="tpa-lead">讓只能帶固定 header 的第三方工具（例如 MuseBot）以你的身分讀寫行程。只能用在公開 MCP。用 OAuth 登入的工具（例如 Claude）在「已連結的應用」管理。</p>
        {list.length === 0 ? (
          <div className="tpa-section"><div className="tpa-empty">
            <h3>還沒有存取權杖</h3>
            <p>建立一組存取權杖，貼進 MuseBot 這類工具的設定，就能讓它讀取你的行程。</p>
            <button type="button" className="tp-btn tp-btn-primary" onClick={() => go('create')}>建立存取權杖</button>
          </div></div>
        ) : (
          <div className="tpa-section">
            <div className="tpa-section-h"><h2>使用中</h2><span className="tpa-count">{list.length} 組</span></div>
            {list.map((t) => (
              <div key={t.id} style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '16px 20px', borderTop: '1px solid var(--color-border)', opacity: t.daysLeft < 0 ? 0.6 : 1 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{t.name} <ExpiryBadge t={t} /></div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}><ScopePills scopes={t.scopes} /></div>
                  <div className="tpa-muted" style={{ fontSize: 'var(--font-size-caption)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <span>行程：{tripScopeText(t.trips)}</span><span>{t.daysLeft < 0 ? `${t.expires} 已到期` : `${t.expires} 到期`}</span><span>最後使用：{t.lastUsed}</span>
                  </div>
                </div>
                <button type="button" className="tp-btn tp-btn-destructive" onClick={() => go('revoke')}>{t.daysLeft < 0 ? '移除' : '撤銷'}</button>
              </div>
            ))}
          </div>
        )}
      </div></div>
      {state === 'reveal' && (
        <div className="tpa-overlay"><div className="tpa-dialog" role="dialog" aria-modal="true" aria-labelledby="a-reveal-t">
          <h2 id="a-reveal-t">已建立「家族群組 MuseBot」</h2>
          <RevealBody withSetup />
          <button type="button" className="tp-btn tp-btn-primary tp-btn-block" onClick={() => go('list')}>我已複製，完成</button>
        </div></div>
      )}
      <RevokeTokenModal open={state === 'revoke'} onClose={() => go('list')} />
    </SettingsShell>
  );
}

/* ── A2（owner 決定 #1766：A 為主，借 C 兩個細節）──
 *   1. 列表每列加到期進度條＋剩餘天數；快到期（≤ 7 天）與已過期的列有「重新建立」：用同一組設定開好預填的建立表單。
 *   2. 勾了任何會改動資料的存取範圍，表單頂端的群組 bot 警告升級為 danger，並點名勾了哪幾個。
 *   其餘同 A：全頁建立表單、警告在表單最上方、明文用不能誤關的對話框附 MuseBot 設定範例、撤銷走 ConfirmModal。 */
const TOKEN_LIFETIME_DAYS = 30;
const STYLES_A2 = `
.tpa2-row { display: flex; gap: 16px; align-items: center; padding: 16px 20px; border-top: 1px solid var(--color-border); }
.tpa2-main { flex: 1; min-width: 0; }
.tpa2-actions { display: flex; gap: 8px; flex-shrink: 0; }
.tpa2-expiry { display: flex; align-items: center; gap: 10px; margin-top: 8px; font-size: var(--font-size-caption); }
.tpa2-expiry .tpc-meter { flex: 0 0 120px; }
.tpa2-expiry-text { color: var(--color-muted); }
.tpa2-expiry-text.soon { color: var(--color-foreground); font-weight: 600; }
.tpa2-expiry-text.expired { color: var(--color-destructive); font-weight: 600; }
.tpc-meter { height: 6px; border-radius: 3px; background: var(--color-tertiary); overflow: hidden; }
.tpc-meter span { display: block; height: 100%; background: var(--color-accent-fill); }
.tpc-meter.soon span { background: var(--color-warning); }
.tpa2-from { display: flex; gap: 10px; align-items: flex-start; border-radius: var(--radius-md); padding: 12px 14px; margin-top: 12px; background: var(--color-background); border: 1px solid var(--color-border); font-size: var(--font-size-footnote); line-height: 1.55; }
@media (max-width: 600px) {
  .tpa2-row { flex-direction: column; align-items: stretch; gap: 12px; padding: 14px 16px; }
  .tpa2-actions { justify-content: flex-end; }
  .tpa2-expiry .tpc-meter { flex: 1 1 auto; }
}
`;
const RECREATE_FROM = TOKENS[1]!;
const draftFrom = (t: Token): Draft => ({ name: t.name, scopes: [...t.scopes], trips: t.trips === 'all' ? 'all' : [...t.trips], days: TOKEN_LIFETIME_DAYS });

function GroupWarningA2({ writeScopes }: { writeScopes: ScopeKey[] }) {
  const danger = writeScopes.length > 0;
  return (
    <div className={`tpa-warn${danger ? ' danger' : ''}`} role={danger ? 'alert' : 'note'} data-testid="proto-group-warning" data-danger={danger}>
      <span className="tpa-warn-icon" aria-hidden="true">!</span>
      <div>
        <b>{GROUP_WARNING}</b>
        {danger
          ? <>你勾了會改動資料的存取範圍（{writeScopes.map((s) => `「${SCOPE[s].name}」`).join('')}）。群組裡任何人都能透過 bot 用你的身分改動你的行程。給群組 bot 用時，請只勾「查看行程」。</>
          : '群組裡任何人都能透過 bot 用你的身分讀你的行程。給群組 bot 用時，建議只勾「查看行程」。'}
      </div>
    </div>
  );
}

function ExpiryLine({ t }: { t: Token }) {
  const expired = t.daysLeft < 0;
  const soon = !expired && t.daysLeft <= 7;
  const pct = Math.max(0, Math.min(100, (t.daysLeft / TOKEN_LIFETIME_DAYS) * 100));
  return (
    <div className="tpa2-expiry">
      <div className={`tpc-meter${soon ? ' soon' : ''}`} aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      <span className={`tpa2-expiry-text${expired ? ' expired' : soon ? ' soon' : ''}`}>
        {expired ? `${t.expires} 已到期，已無法使用` : `還有 ${t.daysLeft} 天（${t.expires} 到期）`}
      </span>
    </div>
  );
}

function TokensA2({ state, go, back }: ScreenProps<TokenState>) {
  const draft = useDraft(state === 'create-write' ? WRITE_DRAFT : state === 'recreate' ? draftFrom(RECREATE_FROM) : DEFAULT_DRAFT);
  if (state === 'create' || state === 'create-write' || state === 'recreate') {
    const { d, setD, toggleScope } = draft;
    const recreate = state === 'recreate';
    const writeScopes = SCOPES.filter((s) => s.write && d.scopes.includes(s.key)).map((s) => s.key);
    return (
      <SettingsShell title={recreate ? '重新建立存取權杖' : '建立存取權杖'} back={() => go('list')} actions={<TitleBarPrimaryAction label="建立" icon="plus" onClick={() => go('reveal')} disabled={!d.name || d.scopes.length === 0} />}>
        <style>{STYLES_A2}</style>
        <div className="tpa-page"><div className="tpa-inner" style={{ maxWidth: 640 }}>
          <GroupWarningA2 writeScopes={writeScopes} />
          {recreate && (
            <div className="tpa2-from" role="note">
              <div>已帶入「{RECREATE_FROM.name}」的設定，可以先調整再建立。建立後會拿到一組新的存取權杖，要貼回工具裡取代舊的；舊的那組照原本的 {RECREATE_FROM.expires} 到期，確認新的能用後可以先撤銷。</div>
            </div>
          )}
          <label className="tpa-field-label" htmlFor="a2-name">名稱</label>
          <input id="a2-name" className="tp-input-long" placeholder="例如：家族群組 MuseBot" value={d.name} onChange={(e) => setD((p) => ({ ...p, name: e.target.value }))} />
          <p className="tpa-info">只有你看得到，用來分辨這組權杖給了哪個工具。</p>
          <span className="tpa-field-label">存取範圍</span>
          <div className="tpa-section">
            {SCOPES.map((s) => (
              <label key={s.key} className="tpa-check">
                <input type="checkbox" checked={d.scopes.includes(s.key)} onChange={() => toggleScope(s.key)} />
                <div><div className="tpa-check-name">{s.name}{s.write && <span className="tpa-pill write">會改動資料</span>}</div><div className="tpa-check-desc">{s.desc}</div></div>
              </label>
            ))}
          </div>
          <p className="tpa-info">{INTERSECTION_NOTE}</p>
          <span className="tpa-field-label">行程範圍</span>
          <TripRadio {...draft} prefix="a2" />
          <span className="tpa-field-label">到期</span>
          <ExpiryPicker d={d} setD={setD} />
        </div></div>
      </SettingsShell>
    );
  }
  const list = state === 'empty' ? [] : TOKENS;
  return (
    <SettingsShell title="存取權杖" back={back} actions={list.length > 0 ? <TitleBarPrimaryAction label="建立" icon="plus" onClick={() => go('create')} /> : undefined}>
      <style>{STYLES_A2}</style>
      <div className="tpa-page"><div className="tpa-inner" style={{ maxWidth: 720 }}>
        <p className="tpa-lead">讓只能帶固定 header 的第三方工具（例如 MuseBot）以你的身分讀寫行程。只能用在公開 MCP。每組最長 90 天就會到期。用 OAuth 登入的工具（例如 Claude）在「已連結的應用」管理。</p>
        {list.length === 0 ? (
          <div className="tpa-section"><div className="tpa-empty">
            <h3>還沒有存取權杖</h3>
            <p>建立一組存取權杖，貼進 MuseBot 這類工具的設定，就能讓它讀取你的行程。</p>
            <button type="button" className="tp-btn tp-btn-primary" onClick={() => go('create')}>建立存取權杖</button>
          </div></div>
        ) : (
          <div className="tpa-section">
            <div className="tpa-section-h"><h2>存取權杖</h2><span className="tpa-count">{list.length} 組</span></div>
            {list.map((t) => {
              const expired = t.daysLeft < 0;
              return (
                <div key={t.id} className="tpa2-row" data-testid={`proto-token-${t.id}`}>
                  <div className="tpa2-main">
                    <div style={{ fontWeight: 700, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', color: expired ? 'var(--color-muted)' : undefined }}>{t.name} <ExpiryBadge t={t} /></div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}><ScopePills scopes={t.scopes} /></div>
                    <div className="tpa-muted" style={{ fontSize: 'var(--font-size-caption)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                      <span>行程：{tripScopeText(t.trips)}</span><span>最後使用：{t.lastUsed}</span>
                    </div>
                    <ExpiryLine t={t} />
                  </div>
                  <div className="tpa2-actions">
                    {t.daysLeft <= 7 && <button type="button" className="tp-btn" onClick={() => go('recreate')} aria-label={`用「${t.name}」的設定重新建立`}>重新建立</button>}
                    <button type="button" className="tp-btn tp-btn-destructive" onClick={() => go('revoke')}>{expired ? '移除' : '撤銷'}</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div></div>
      {state === 'reveal' && (
        <div className="tpa-overlay"><div className="tpa-dialog" role="dialog" aria-modal="true" aria-labelledby="a2-reveal-t">
          <h2 id="a2-reveal-t">已建立「家族群組 MuseBot」</h2>
          <RevealBody withSetup />
          <button type="button" className="tp-btn tp-btn-primary tp-btn-block" onClick={() => go('list')}>我已複製，完成</button>
        </div></div>
      )}
      <RevokeTokenModal open={state === 'revoke'} onClose={() => go('list')} />
    </SettingsShell>
  );
}

/* ── B：表格（手機轉堆疊卡）＋建立用 sheet＋明文以清單頂端一次性橫幅呈現 ── */
const STYLES_B = `
.tpb-table { width: 100%; border-collapse: collapse; font-size: var(--font-size-footnote); }
.tpb-table th { text-align: left; font-size: var(--font-size-caption); color: var(--color-muted); font-weight: 600; padding: 10px 16px; border-bottom: 1px solid var(--color-border); white-space: nowrap; }
.tpb-table td { padding: 14px 16px; border-bottom: 1px solid var(--color-border); vertical-align: top; }
.tpb-table tr:last-child td { border-bottom: 0; }
.tpb-table tr.is-new td { background: var(--color-accent-subtle); }
.tpb-pills { display: flex; gap: 4px; flex-wrap: wrap; }
@media (max-width: 760px) {
  .tpb-table thead { display: none; }
  .tpb-table, .tpb-table tbody, .tpb-table tr, .tpb-table td { display: block; width: 100%; }
  .tpb-table tr { padding: 12px 16px; border-bottom: 1px solid var(--color-border); }
  .tpb-table td { border: 0; padding: 3px 0; }
  .tpb-table td[data-label]::before { content: attr(data-label) '：'; color: var(--color-muted); font-size: var(--font-size-caption); }
}
.tpb-sheet-wrap { position: fixed; inset: 0; z-index: 900; background: rgba(0,0,0,.4); display: flex; justify-content: flex-end; }
.tpb-sheet { background: var(--color-background); width: min(480px, 100vw); height: 100%; overflow: auto; display: flex; flex-direction: column; box-shadow: -12px 0 40px rgba(0,0,0,.2); }
.tpb-sheet-h { position: sticky; top: 0; background: var(--color-background); display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--color-border); z-index: 1; }
.tpb-sheet-h h2 { margin: 0; font-size: var(--font-size-headline); }
.tpb-sheet-body { padding: 4px 16px 32px; }
.tpb-sheet-foot { position: sticky; bottom: 0; background: var(--color-background); padding: 12px 16px; border-top: 1px solid var(--color-border); display: flex; gap: 8px; justify-content: flex-end; }
@media (max-width: 760px) {
  .tpb-sheet-wrap { align-items: flex-end; }
  .tpb-sheet { width: 100%; height: auto; max-height: 92dvh; border-radius: 20px 20px 0 0; }
}
.tpb-scope-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.tpb-scope-grid label { border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: 10px 12px; display: flex; gap: 8px; align-items: flex-start; cursor: pointer; min-height: 44px; font-size: var(--font-size-footnote); }
.tpb-scope-grid label.on { border-color: var(--color-accent-fill); background: var(--color-accent-subtle); }
.tpb-scope-grid input { accent-color: var(--color-accent-fill); margin-top: 2px; }
.tpb-banner { background: var(--color-background); border: 2px solid var(--color-accent-fill); border-radius: var(--radius-lg); padding: 16px; margin-bottom: 16px; display: flex; flex-direction: column; gap: 10px; }
.tpb-banner h3 { margin: 0; font-size: var(--font-size-headline); }
`;
function TokensB({ state, go, back }: ScreenProps<TokenState>) {
  const draft = useDraft(state === 'create-write' ? WRITE_DRAFT : DEFAULT_DRAFT);
  const { d, setD, toggleScope, hasWrite } = draft;
  const creating = state === 'create' || state === 'create-write';
  const list = state === 'empty' ? [] : state === 'reveal' ? [{ ...TOKENS[0]!, id: 'new', name: '家族群組 MuseBot', lastUsed: '尚未使用', daysLeft: 30, expires: '2027/01/10' }, ...TOKENS.slice(1)] : TOKENS;
  return (
    <SettingsShell title="存取權杖" back={back} actions={<TitleBarPrimaryAction label="新增" icon="plus" onClick={() => go('create')} />}>
      <style>{STYLES_B}</style>
      <div className="tpa-page"><div className="tpa-inner">
        <p className="tpa-lead">貼進第三方工具（例如 MuseBot）的長效憑證，只能用在公開 MCP，可隨時撤銷。</p>
        {state === 'reveal' && (
          <div className="tpb-banner" role="status">
            <h3>新的存取權杖「家族群組 MuseBot」</h3>
            <RevealBody />
            <div><button type="button" className="tp-btn" onClick={() => go('list')}>我已複製，隱藏</button></div>
          </div>
        )}
        <div className="tpa-section">
          {list.length === 0 ? (
            <div className="tpa-empty"><h3>還沒有存取權杖</h3><p>按右上「新增」建立第一組。</p></div>
          ) : (
            <table className="tpb-table">
              <thead><tr><th>名稱</th><th>存取範圍</th><th>行程範圍</th><th>到期</th><th>最後使用</th><th><span className="sr-only">動作</span></th></tr></thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} className={t.id === 'new' ? 'is-new' : ''} style={{ opacity: t.daysLeft < 0 ? 0.6 : 1 }}>
                    <td style={{ fontWeight: 700 }}>{t.name}</td>
                    <td data-label="存取範圍"><span className="tpb-pills"><ScopePills scopes={t.scopes} /></span></td>
                    <td data-label="行程範圍">{tripScopeText(t.trips)}</td>
                    <td data-label="到期">{t.expires} <ExpiryBadge t={t} /></td>
                    <td data-label="最後使用">{t.lastUsed}</td>
                    <td style={{ textAlign: 'right' }}><button type="button" className="tp-btn tp-btn-ghost" style={{ color: 'var(--color-destructive)' }} onClick={() => go('revoke')}>撤銷</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div></div>
      {creating && (
        <div className="tpb-sheet-wrap"><div className="tpb-sheet" role="dialog" aria-modal="true" aria-labelledby="b-sheet-t">
          <div className="tpb-sheet-h"><button type="button" className="tp-btn tp-btn-ghost" onClick={() => go('list')}>取消</button><h2 id="b-sheet-t">新增存取權杖</h2><span style={{ width: 64 }} /></div>
          <div className="tpb-sheet-body">
            <label className="tpa-field-label" htmlFor="b-name">名稱</label>
            <input id="b-name" className="tp-input-long" placeholder="例如：家族群組 MuseBot" value={d.name} onChange={(e) => setD((p) => ({ ...p, name: e.target.value }))} />
            <span className="tpa-field-label">存取範圍</span>
            <div className="tpb-scope-grid">
              {SCOPES.map((s) => (
                <label key={s.key} className={d.scopes.includes(s.key) ? 'on' : ''}>
                  <input type="checkbox" checked={d.scopes.includes(s.key)} onChange={() => toggleScope(s.key)} />
                  <span><b>{s.name}</b><br /><span className="tpa-muted">{s.desc}</span></span>
                </label>
              ))}
            </div>
            <div style={{ marginTop: 10 }}><GroupWarning danger={hasWrite} compact /></div>
            <p className="tpa-info">{INTERSECTION_NOTE}</p>
            <span className="tpa-field-label">行程範圍</span>
            <TripRadio {...draft} prefix="b" />
            <span className="tpa-field-label">到期</span>
            <ExpiryPicker d={d} setD={setD} />
          </div>
          <div className="tpb-sheet-foot"><button type="button" className="tp-btn tp-btn-primary" disabled={!d.name || d.scopes.length === 0} onClick={() => go('reveal')}>建立</button></div>
        </div></div>
      )}
      <RevokeTokenModal open={state === 'revoke'} onClose={() => go('list')} />
    </SettingsShell>
  );
}

/* ── C：用途優先的三步驟（先問「給誰用」，群組 bot 直接帶入只讀）＋明文全頁含設定步驟 ── */
const STYLES_C = `
.tpc-cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
.tpc-card { background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.tpc-card h3 { margin: 0; font-size: var(--font-size-headline); display: flex; gap: 8px; align-items: center; justify-content: space-between; }
.tpc-meter { height: 6px; border-radius: 3px; background: var(--color-tertiary); overflow: hidden; }
.tpc-meter span { display: block; height: 100%; background: var(--color-accent-fill); }
.tpc-meter.soon span { background: var(--color-warning); }
.tpc-row { display: flex; justify-content: space-between; font-size: var(--font-size-caption); color: var(--color-muted); gap: 8px; }
.tpc-wiz { max-width: 560px; margin: 0 auto; padding: 24px 16px 120px; display: flex; flex-direction: column; gap: 16px; }
.tpc-steps { display: flex; gap: 6px; }
.tpc-steps span { flex: 1; height: 4px; border-radius: 2px; background: var(--color-tertiary); }
.tpc-steps span.on { background: var(--color-accent-fill); }
.tpc-q { margin: 0; font-size: var(--font-size-title2); font-weight: 800; letter-spacing: -0.01em; }
.tpc-choice { text-align: left; background: var(--color-background); border: 2px solid var(--color-border); border-radius: var(--radius-lg); padding: 16px; font: inherit; color: inherit; cursor: pointer; display: flex; flex-direction: column; gap: 4px; }
.tpc-choice[aria-pressed="true"] { border-color: var(--color-accent-fill); background: var(--color-accent-subtle); }
.tpc-choice b { font-size: var(--font-size-callout); }
.tpc-choice span { font-size: var(--font-size-footnote); color: var(--color-muted); }
.tpc-adv summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; font-weight: 600; color: var(--color-accent-text); }
.tpc-summary { background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); }
.tpc-summary div { display: flex; justify-content: space-between; gap: 12px; padding: 12px 16px; font-size: var(--font-size-footnote); }
.tpc-summary div + div { border-top: 1px solid var(--color-border); }
.tpc-nav { display: flex; justify-content: space-between; gap: 8px; }
.tpc-ol { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 10px; font-size: var(--font-size-callout); }
`;
function TokensC({ state, go, back, step: initialStep }: ScreenProps<TokenState>) {
  const draft = useDraft(state === 'create-write' ? { ...WRITE_DRAFT, scopes: ['trips:read'] } : { ...DEFAULT_DRAFT, name: '家族群組 MuseBot' });
  const { d, setD, toggleScope, hasWrite } = draft;
  const [step, setStep] = useState(initialStep);
  const [use, setUse] = useState<'group' | 'self'>('group');
  useEffect(() => setStep(initialStep), [initialStep, state]);

  if (state === 'create' || state === 'create-write') {
    return (
      <SettingsShell title="建立存取權杖" back={() => (step > 1 ? setStep(step - 1) : go('list'))}>
        <style>{STYLES_C}</style>
        <div className="tpc-wiz">
          <div className="tpc-steps" aria-label={`步驟 ${step}／3`}>{[1, 2, 3].map((n) => <span key={n} className={n <= step ? 'on' : ''} />)}</div>
          {step === 1 && (<>
            <h2 className="tpc-q">這組存取權杖要給誰用？</h2>
            <button type="button" className="tpc-choice" aria-pressed={use === 'group'} onClick={() => { setUse('group'); setD((p) => ({ ...p, scopes: ['trips:read'] })); }}>
              <b>群組裡的 bot（例如 LINE／Telegram 群組的 MuseBot）</b><span>群組成員都會透過它用到你的權限，只建議讀取</span>
            </button>
            <button type="button" className="tpc-choice" aria-pressed={use === 'self'} onClick={() => setUse('self')}>
              <b>只有我自己用的工具</b><span>例如私訊用的 bot、自己的腳本</span>
            </button>
            {use === 'group' && <GroupWarning />}
          </>)}
          {step === 2 && (<>
            <h2 className="tpc-q">它可以碰什麼？</h2>
            <span className="tpa-field-label" style={{ margin: '0 4px' }}>存取範圍</span>
            <div className="tpa-section" style={{ margin: 0 }}>
              {SCOPES.filter((s) => !s.write).map((s) => (
                <label key={s.key} className="tpa-check"><input type="checkbox" checked={d.scopes.includes(s.key)} onChange={() => toggleScope(s.key)} /><div><div className="tpa-check-name">{s.name}</div><div className="tpa-check-desc">{s.desc}</div></div></label>
              ))}
            </div>
            <details className="tpc-adv" open={use === 'self' || hasWrite}>
              <summary>會改動資料的存取範圍{use === 'group' ? '（群組 bot 不建議）' : ''}</summary>
              {use === 'group' && <div style={{ marginBottom: 8 }}><GroupWarning danger={hasWrite} compact /></div>}
              <div className="tpa-section" style={{ margin: 0 }}>
                {SCOPES.filter((s) => s.write).map((s) => (
                  <label key={s.key} className="tpa-check"><input type="checkbox" checked={d.scopes.includes(s.key)} onChange={() => toggleScope(s.key)} /><div><div className="tpa-check-name">{s.name}</div><div className="tpa-check-desc">{s.desc}</div></div></label>
                ))}
              </div>
            </details>
            <p className="tpa-info" style={{ margin: 0 }}>{INTERSECTION_NOTE}</p>
            <span className="tpa-field-label" style={{ margin: '8px 4px 0' }}>行程範圍</span>
            <TripRadio {...draft} prefix="c" />
          </>)}
          {step === 3 && (<>
            <h2 className="tpc-q">取個名字、設定到期</h2>
            <input className="tp-input-long" aria-label="名稱" value={d.name} onChange={(e) => setD((p) => ({ ...p, name: e.target.value }))} />
            <ExpiryPicker d={d} setD={setD} />
            <div className="tpc-summary">
              <div><span className="tpa-muted">用途</span><span>{use === 'group' ? '群組 bot' : '自己用'}</span></div>
              <div><span className="tpa-muted">存取範圍</span><span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}><ScopePills scopes={d.scopes} /></span></div>
              <div><span className="tpa-muted">行程範圍</span><span>{tripScopeText(d.trips)}</span></div>
              <div><span className="tpa-muted">到期</span><span>{EXPIRY_OPTIONS.find((o) => o.days === d.days)?.date}</span></div>
            </div>
          </>)}
          <div className="tpc-nav">
            <button type="button" className="tp-btn" onClick={() => (step > 1 ? setStep(step - 1) : go('list'))}>{step > 1 ? '上一步' : '取消'}</button>
            {step < 3
              ? <button type="button" className="tp-btn tp-btn-primary" onClick={() => setStep(step + 1)}>下一步</button>
              : <button type="button" className="tp-btn tp-btn-primary" onClick={() => go('reveal')}>建立</button>}
          </div>
        </div>
      </SettingsShell>
    );
  }
  if (state === 'reveal') {
    return (
      <SettingsShell title="存取權杖已建立" back={() => go('list')}>
        <style>{STYLES_C}</style>
        <div className="tpc-wiz">
          <h2 className="tpc-q">把它貼進 MuseBot</h2>
          <RevealBody />
          <ol className="tpc-ol">
            <li>打開 MuseBot 的設定檔，找到 MCP 伺服器設定。</li>
            <li>網址填 <span className="tpa-pill mono">{MCP_URL}</span></li>
            <li>Header 加上 <span className="tpa-pill mono">Authorization: Bearer &lt;剛剛的存取權杖&gt;</span></li>
            <li>在群組裡問 bot「我下週的行程？」測試看看。</li>
          </ol>
          <button type="button" className="tp-btn tp-btn-primary tp-btn-block" onClick={() => go('list')}>我已複製，完成</button>
        </div>
      </SettingsShell>
    );
  }
  const list = state === 'empty' ? [] : TOKENS;
  return (
    <SettingsShell title="存取權杖" back={back} actions={<TitleBarPrimaryAction label="建立" icon="plus" onClick={() => go('create')} />}>
      <style>{STYLES_C}</style>
      <div className="tpa-page"><div className="tpa-inner">
        <p className="tpa-lead">讓 MuseBot 這類工具以你的身分存取行程。每組都會到期（最長 90 天）。</p>
        {list.length === 0 ? (
          <div className="tpa-section"><div className="tpa-empty"><h3>還沒有存取權杖</h3><p>按「建立」，跟著三個步驟產生第一組。</p></div></div>
        ) : (
          <div className="tpc-cards">
            {list.map((t) => (
              <div key={t.id} className="tpc-card" style={{ opacity: t.daysLeft < 0 ? 0.6 : 1 }}>
                <h3>{t.name} <ExpiryBadge t={t} /></h3>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}><ScopePills scopes={t.scopes} /></div>
                <div className="tpc-row"><span>行程</span><span>{tripScopeText(t.trips)}</span></div>
                <div className={`tpc-meter${t.daysLeft <= 7 ? ' soon' : ''}`} aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, (t.daysLeft / 30) * 100))}%` }} /></div>
                <div className="tpc-row"><span>{t.daysLeft < 0 ? `${t.expires} 已到期` : `還有 ${t.daysLeft} 天（${t.expires}）`}</span><span>最後使用 {t.lastUsed}</span></div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  {t.daysLeft <= 7 && <button type="button" className="tp-btn">重新建立</button>}
                  <button type="button" className="tp-btn tp-btn-destructive" onClick={() => go('revoke')}>撤銷</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div></div>
      <RevokeTokenModal open={state === 'revoke'} onClose={() => go('list')} />
    </SettingsShell>
  );
}

/* ═════════════ 已連結的應用 ═════════════ */

type AppsState = 'list' | 'detail' | 'empty' | 'revoke';

function RevokeAppModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <ConfirmModal
      open={open}
      title="撤銷 Claude 的存取權？"
      message="撤銷後 Claude 會立即失去查看行程、修改行程、查看收藏的存取範圍。之後想再用，要在 Claude 重新連結並同意。"
      confirmLabel="確認撤銷"
      onConfirm={onClose}
      onCancel={onClose}
    />
  );
}
const AppLogo = ({ name }: { name: string }) => (
  <div aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 'var(--radius-md)', background: 'var(--color-accent-subtle)', color: 'var(--color-accent)', display: 'grid', placeItems: 'center', fontWeight: 700, flexShrink: 0 }}>{name.slice(0, 1)}</div>
);
const AppsLead = () => (
  <p className="tpa-lead">透過 OAuth 同意畫面授權過的第三方工具（例如 Claude）。撤銷後立即失效。貼 header 用的存取權杖在 <a href="?screen=tokens" style={{ color: 'var(--color-accent-text)' }}>存取權杖</a> 另外管理。</p>
);
const AiCardStub = () => <div className="tpa-stub">（既有「Tripline AI 排程」授權卡，位置不變，不在本票範圍）</div>;

/* ── A：沿用現有頁，每列展開顯示存取範圍與行程範圍 ── */
function AppsA({ state, go, back }: ScreenProps<AppsState>) {
  const list = state === 'empty' ? [] : APPS;
  return (
    <SettingsShell title="已連結的應用" back={back}>
      <div className="tpa-page"><div className="tpa-inner" style={{ maxWidth: 720 }}>
        <AppsLead />
        <AiCardStub />
        <div className="tpa-section">
          <div className="tpa-section-h"><h2>授權中</h2><span className="tpa-count">{list.length} 個</span></div>
          {list.length === 0 && <div className="tpa-empty"><h3>還沒有已連結的應用</h3><p>在 Claude 等工具新增 Tripline 連接器並同意後，會出現在這裡。</p></div>}
          {list.map((a) => (
            <div key={a.id} style={{ display: 'flex', gap: 16, alignItems: 'flex-start', padding: '16px 20px', borderTop: '1px solid var(--color-border)' }}>
              <AppLogo name={a.name} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{a.name} <span className="tpa-muted" style={{ fontWeight: 400, fontSize: 'var(--font-size-caption)' }}>{a.desc}</span></div>
                <dl style={{ margin: '8px 0 0', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', fontSize: 'var(--font-size-footnote)' }}>
                  <dt className="tpa-muted">存取範圍</dt><dd style={{ margin: 0, display: 'flex', gap: 4, flexWrap: 'wrap' }}><ScopePills scopes={a.scopes} /></dd>
                  <dt className="tpa-muted">行程範圍</dt><dd style={{ margin: 0 }}>{tripScopeText(a.trips)}</dd>
                  <dt className="tpa-muted">授權於</dt><dd style={{ margin: 0 }}>{a.granted}・最後使用 {a.lastUsed}</dd>
                </dl>
              </div>
              <button type="button" className="tp-btn tp-btn-destructive" onClick={() => go('revoke')}>撤銷</button>
            </div>
          ))}
        </div>
      </div></div>
      <RevokeAppModal open={state === 'revoke'} onClose={() => go('list')} />
    </SettingsShell>
  );
}

/* ── B：精簡清單＋下鑽詳情頁（撤銷在詳情頁底部 danger zone，對齊 DESIGN 表單頁破壞性動作） ── */
function AppsB({ state, go, back }: ScreenProps<AppsState>) {
  if (state === 'detail' || state === 'revoke') {
    const a = APPS[0]!;
    return (
      <SettingsShell title={a.name} back={() => go('list')}>
        <div className="tpa-page"><div className="tpa-inner" style={{ maxWidth: 640 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', margin: '8px 4px 16px' }}>
            <AppLogo name={a.name} /><div><div style={{ fontWeight: 700, fontSize: 'var(--font-size-headline)' }}>{a.name}</div><div className="tpa-muted" style={{ fontSize: 'var(--font-size-footnote)' }}>{a.desc}・授權於 {a.granted}・最後使用 {a.lastUsed}</div></div>
          </div>
          <span className="tpa-field-label">可以做的事（存取範圍）</span>
          <div className="tpa-section">
            {SCOPES.map((s) => {
              const on = a.scopes.includes(s.key);
              return (
                <div key={s.key} className="tpa-check" style={{ cursor: 'default', opacity: on ? 1 : 0.5 }}>
                  <span aria-hidden="true" style={{ width: 20, textAlign: 'center', fontWeight: 800, color: on ? 'var(--color-accent-text)' : 'var(--color-muted)' }}>{on ? '✓' : '—'}</span>
                  <div><div className="tpa-check-name">{s.name}{on && s.write && <span className="tpa-pill write">會改動資料</span>}</div><div className="tpa-check-desc">{on ? s.desc : '未授權'}</div></div>
                </div>
              );
            })}
          </div>
          <p className="tpa-info">{INTERSECTION_NOTE}</p>
          <span className="tpa-field-label">可以碰的行程（行程範圍）</span>
          <div className="tpa-section">
            <div className="tpa-check" style={{ cursor: 'default' }}><div><div className="tpa-check-name">全部行程</div><div className="tpa-check-desc">目前 {TRIPS.length} 個，之後新建或加入的也包含在內</div></div></div>
          </div>
          <p className="tpa-info">想縮小範圍：撤銷後在 Claude 重新連結，於同意畫面重新勾選。</p>
          <div className="tpa-section" style={{ marginTop: 32 }}>
            <button type="button" onClick={() => go('revoke')} style={{ width: '100%', minHeight: 52, background: 'none', border: 0, font: 'inherit', fontWeight: 600, color: 'var(--color-destructive)', cursor: 'pointer' }}>撤銷 {a.name} 的存取權</button>
          </div>
        </div></div>
        <RevokeAppModal open={state === 'revoke'} onClose={() => go('detail')} />
      </SettingsShell>
    );
  }
  const list = state === 'empty' ? [] : APPS;
  return (
    <SettingsShell title="已連結的應用" back={back}>
      <div className="tpa-page"><div className="tpa-inner" style={{ maxWidth: 720 }}>
        <AppsLead />
        <AiCardStub />
        <div className="tpa-section">
          {list.length === 0 && <div className="tpa-empty"><h3>還沒有已連結的應用</h3><p>在 Claude 等工具新增 Tripline 連接器並同意後，會出現在這裡。</p></div>}
          {list.map((a, i) => (
            <button key={a.id} type="button" onClick={() => go('detail')} style={{ display: 'flex', width: '100%', gap: 14, alignItems: 'center', padding: '12px 16px', background: 'none', border: 0, borderTop: i ? '1px solid var(--color-border)' : 0, font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer', minHeight: 64 }}>
              <AppLogo name={a.name} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{a.name}</div>
                <div className="tpa-muted" style={{ fontSize: 'var(--font-size-footnote)' }}>{a.scopes.some((s) => SCOPE[s].write) ? '可讀寫' : '唯讀'}・{tripScopeText(a.trips)}・最後使用 {a.lastUsed}</div>
              </div>
              <span aria-hidden="true" className="tpa-muted" style={{ fontSize: 20 }}>›</span>
            </button>
          ))}
        </div>
      </div></div>
    </SettingsShell>
  );
}

/* ── C：權限矩陣（應用 × 存取範圍），一眼比較誰能做什麼；手機轉成每個應用一張卡的格狀 ── */
const STYLES_APPS_C = `
.tpm-table { width: 100%; border-collapse: collapse; font-size: var(--font-size-footnote); }
.tpm-table th, .tpm-table td { padding: 12px 10px; border-bottom: 1px solid var(--color-border); text-align: center; }
.tpm-table th { font-size: var(--font-size-caption); color: var(--color-muted); font-weight: 600; }
.tpm-table th:first-child, .tpm-table td:first-child { text-align: left; padding-left: 16px; }
.tpm-table tr:last-child td { border-bottom: 0; }
.tpm-yes { font-weight: 800; color: var(--color-accent-text); }
.tpm-yes.write { color: var(--color-foreground); background: var(--color-warning-bg); border-radius: var(--radius-xs); padding: 2px 6px; }
.tpm-no { color: var(--color-muted); }
.tpm-cards { display: none; }
@media (max-width: 760px) {
  .tpm-table { display: none; }
  .tpm-cards { display: flex; flex-direction: column; }
  .tpm-card { padding: 14px 16px; border-bottom: 1px solid var(--color-border); }
  .tpm-card:last-child { border-bottom: 0; }
  .tpm-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 10px 0; }
  .tpm-grid span { font-size: var(--font-size-caption); border-radius: var(--radius-sm); padding: 6px; text-align: center; background: var(--color-tertiary); color: var(--color-muted); }
  .tpm-grid span.on { background: var(--color-accent-subtle); color: var(--color-foreground); font-weight: 700; }
  .tpm-grid span.on.write { background: var(--color-warning-bg); }
}
`;
function AppsC({ state, go, back }: ScreenProps<AppsState>) {
  const list = state === 'empty' ? [] : APPS;
  return (
    <SettingsShell title="已連結的應用" back={back}>
      <style>{STYLES_APPS_C}</style>
      <div className="tpa-page"><div className="tpa-inner">
        <AppsLead />
        <AiCardStub />
        <div className="tpa-section">
          {list.length === 0 ? <div className="tpa-empty"><h3>還沒有已連結的應用</h3><p>在 Claude 等工具新增 Tripline 連接器並同意後，會出現在這裡。</p></div> : (<>
            <table className="tpm-table">
              <thead><tr><th>應用</th>{SCOPES.map((s) => <th key={s.key} title={s.key}>{s.name}</th>)}<th>行程範圍</th><th>最後使用</th><th><span className="sr-only">動作</span></th></tr></thead>
              <tbody>
                {list.map((a) => (
                  <tr key={a.id}>
                    <td><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><AppLogo name={a.name} /><div><b>{a.name}</b><div className="tpa-muted" style={{ fontSize: 'var(--font-size-caption)' }}>授權於 {a.granted}</div></div></div></td>
                    {SCOPES.map((s) => <td key={s.key}>{a.scopes.includes(s.key) ? <span className={`tpm-yes${s.write ? ' write' : ''}`} aria-label="有">✓</span> : <span className="tpm-no" aria-label="無">—</span>}</td>)}
                    <td>{tripScopeText(a.trips)}</td>
                    <td>{a.lastUsed}</td>
                    <td><button type="button" className="tp-btn tp-btn-destructive" onClick={() => go('revoke')}>撤銷</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="tpm-cards">
              {list.map((a) => (
                <div key={a.id} className="tpm-card">
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><AppLogo name={a.name} /><div style={{ flex: 1 }}><b>{a.name}</b><div className="tpa-muted" style={{ fontSize: 'var(--font-size-caption)' }}>{tripScopeText(a.trips)}・最後使用 {a.lastUsed}</div></div></div>
                  <div className="tpm-grid">{SCOPES.map((s) => <span key={s.key} className={`${a.scopes.includes(s.key) ? 'on' : ''}${s.write ? ' write' : ''}`}>{a.scopes.includes(s.key) ? '✓ ' : ''}{s.name}</span>)}</div>
                  <button type="button" className="tp-btn tp-btn-destructive tp-btn-block" onClick={() => go('revoke')}>撤銷</button>
                </div>
              ))}
            </div>
          </>)}
        </div>
        <p className="tpa-info">黃底＝會改動資料的存取範圍。{INTERSECTION_NOTE}</p>
      </div></div>
      <RevokeAppModal open={state === 'revoke'} onClose={() => go('list')} />
    </SettingsShell>
  );
}

/* ═════════════ OAuth 同意頁（無 app shell，比照現有 ConsentPage 置中卡片） ═════════════ */

type ConsentState = 'write' | 'read' | 'trips';
const REQ: Record<ConsentState, ScopeKey[]> = {
  write: ['trips:read', 'trips:write', 'favorites:read'],
  read: ['trips:read'],
  trips: ['trips:read', 'trips:write', 'favorites:read'],
};
const STYLES_CONSENT = `
.tpo-shell { min-height: 100dvh; display: flex; flex-direction: column; align-items: center; padding: 40px 16px 120px; gap: 16px; background: var(--color-secondary); }
.tpo-card { max-width: 480px; width: 100%; background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 28px 24px; display: flex; flex-direction: column; gap: 18px; }
.tpo-head { text-align: center; display: flex; flex-direction: column; gap: 6px; align-items: center; }
.tpo-eyebrow { font-size: var(--font-size-eyebrow); font-weight: 700; letter-spacing: .22em; color: var(--color-muted); }
.tpo-title { margin: 0; font-size: var(--font-size-title2); font-weight: 700; letter-spacing: -0.01em; }
.tpo-app { color: var(--color-accent-text); }
.tpo-who { font-size: var(--font-size-footnote); color: var(--color-muted); }
.tpo-actions { display: flex; gap: 12px; }
.tpo-actions .tp-btn { flex: 1; min-height: 48px; }
.tpo-note { font-size: var(--font-size-footnote); color: var(--color-muted); text-align: center; margin: 0; }
.tpo-h { margin: 0 0 6px; font-size: var(--font-size-callout); font-weight: 700; }
.tpo-sentence { font-size: var(--font-size-title3); line-height: 1.5; font-weight: 600; margin: 0; }
.tpo-chip { display: inline-block; border-bottom: 2px dashed var(--color-accent-fill); color: var(--color-accent-text); padding: 0 2px; }
.tpo-off { display: flex; flex-direction: column; gap: 6px; font-size: var(--font-size-footnote); background: var(--color-tertiary); border-radius: var(--radius-md); padding: 12px 14px; }
@media (min-width: 1024px) { .tpo-shell { justify-content: center; } }
`;
function ConsentHead({ app, step }: { app: string; step?: string }) {
  return (
    <div className="tpo-head">
      <AppLogo name={app} />
      <div className="tpo-eyebrow">{step ?? '授權請求'}</div>
      <h1 className="tpo-title"><span className="tpo-app">{app}</span> 想要存取你的 Tripline</h1>
      <div className="tpo-who">以 ray@example.com 登入・<a href="#" style={{ color: 'var(--color-accent-text)' }}>不是你？</a></div>
    </div>
  );
}
function useConsentDraft(state: ConsentState) {
  return useDraft({ name: '', scopes: ['trips:read'], trips: state === 'trips' ? ['okinawa-2026', 'hokkaido-2027'] : 'all', days: 30 });
}

/* ── A：單卡勾選（現有同意頁加上勾選框與行程範圍） ── */
function ConsentA({ state }: ScreenProps<ConsentState>) {
  const draft = useConsentDraft(state);
  const { d, toggleScope, hasWrite } = draft;
  return (
    <div className="tpo-card">
      <ConsentHead app="Claude" />
      <div>
        <h2 className="tpo-h">存取範圍</h2>
        <div className="tpa-section" style={{ margin: 0 }}>
          {REQ[state].map((k) => (
            <label key={k} className="tpa-check"><input type="checkbox" checked={d.scopes.includes(k)} onChange={() => toggleScope(k)} /><div><div className="tpa-check-name">{SCOPE[k].name}{SCOPE[k].write && <span className="tpa-pill write">會改動資料</span>}</div><div className="tpa-check-desc">{SCOPE[k].desc}</div></div></label>
          ))}
        </div>
        <p className="tpa-info">Claude 要求的項目都列在這裡；預設只勾「查看行程」，其他要你自己勾。{hasWrite ? '' : ''}</p>
      </div>
      <div>
        <h2 className="tpo-h">行程範圍</h2>
        <TripRadio {...draft} prefix="oa" />
      </div>
      <p className="tpa-info" style={{ margin: 0 }}>{INTERSECTION_NOTE}</p>
      <div className="tpo-actions"><button type="button" className="tp-btn">拒絕</button><button type="button" className="tp-btn tp-btn-primary" disabled={d.scopes.length === 0 || (d.trips !== 'all' && d.trips.length === 0)}>同意</button></div>
      <p className="tpo-note">可隨時在「帳號設定 → 已連結的應用」撤銷。</p>
    </div>
  );
}

/* ── B：兩步驟（先存取範圍、再行程範圍＋摘要確認） ── */
function ConsentB({ state, step: initialStep }: ScreenProps<ConsentState>) {
  const draft = useConsentDraft(state);
  const { d, toggleScope } = draft;
  const [step, setStep] = useState(initialStep > 2 ? 2 : initialStep);
  useEffect(() => setStep(initialStep > 2 ? 2 : initialStep), [initialStep, state]);
  return (
    <div className="tpo-card">
      <ConsentHead app="Claude" step={`步驟 ${step}／2`} />
      {step === 1 ? (<>
        <div>
          <h2 className="tpo-h">Claude 可以做什麼？</h2>
          <div className="tpa-section" style={{ margin: 0 }}>
            {REQ[state].map((k) => (
              <label key={k} className="tpa-check"><input type="checkbox" checked={d.scopes.includes(k)} onChange={() => toggleScope(k)} /><div><div className="tpa-check-name">{SCOPE[k].name}{SCOPE[k].write && <span className="tpa-pill write">會改動資料</span>}</div><div className="tpa-check-desc">{SCOPE[k].desc}</div></div></label>
            ))}
          </div>
          <p className="tpa-info">預設只勾「查看行程」。</p>
        </div>
        <div className="tpo-actions"><button type="button" className="tp-btn">拒絕</button><button type="button" className="tp-btn tp-btn-primary" disabled={d.scopes.length === 0} onClick={() => setStep(2)}>下一步</button></div>
      </>) : (<>
        <div>
          <h2 className="tpo-h">Claude 可以碰哪些行程？</h2>
          <TripRadio {...draft} prefix="ob" />
        </div>
        <div className="tpo-off">
          <b>你即將同意</b>
          <span>存取範圍：{d.scopes.map((s) => SCOPE[s].name).join('、')}</span>
          <span>行程範圍：{tripScopeText(d.trips)}</span>
          <span className="tpa-muted">{INTERSECTION_NOTE}</span>
        </div>
        <div className="tpo-actions"><button type="button" className="tp-btn" onClick={() => setStep(1)}>上一步</button><button type="button" className="tp-btn tp-btn-primary">同意</button></div>
      </>)}
      <p className="tpo-note">可隨時在「帳號設定 → 已連結的應用」撤銷。</p>
    </div>
  );
}

/* ── C：一句話摘要（最小權限）＋「自訂」展開；沒給的項目明列 ── */
function ConsentC({ state }: ScreenProps<ConsentState>) {
  const draft = useConsentDraft(state);
  const { d, toggleScope } = draft;
  const [open, setOpen] = useState(state === 'trips');
  useEffect(() => setOpen(state === 'trips'), [state]);
  const notGranted = REQ[state].filter((k) => !d.scopes.includes(k));
  const verbs = d.scopes.map((s) => SCOPE[s].name.replace('行程', '').replace('收藏', '收藏')).join('、');
  return (
    <div className="tpo-card">
      <ConsentHead app="Claude" />
      <p className="tpo-sentence">Claude 將能 <span className="tpo-chip">{verbs || '（未選）'}</span> 你的 <span className="tpo-chip">{d.trips === 'all' ? '全部行程' : `${d.trips.length} 個指定行程`}</span>，以你的成員角色為上限。</p>
      {notGranted.length > 0 && (
        <div className="tpo-off">
          <b>Claude 也要求了，但預設不給：</b>
          {notGranted.map((k) => <span key={k}>・{SCOPE[k].name}（{SCOPE[k].desc}）</span>)}
        </div>
      )}
      <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 600, color: 'var(--color-accent-text)' }}>自訂存取範圍與行程範圍</summary>
        <div className="tpa-section" style={{ margin: '4px 0 12px' }}>
          {REQ[state].map((k) => (
            <label key={k} className="tpa-check"><input type="checkbox" checked={d.scopes.includes(k)} onChange={() => toggleScope(k)} /><div><div className="tpa-check-name">{SCOPE[k].name}{SCOPE[k].write && <span className="tpa-pill write">會改動資料</span>}</div><div className="tpa-check-desc">{SCOPE[k].desc}</div></div></label>
          ))}
        </div>
        <TripRadio {...draft} prefix="oc" />
      </details>
      <div className="tpo-actions"><button type="button" className="tp-btn">拒絕</button><button type="button" className="tp-btn tp-btn-primary">同意</button></div>
      <p className="tpo-note">可隨時在「帳號設定 → 已連結的應用」撤銷。</p>
    </div>
  );
}

/* ═════════════ 切換與路由 ═════════════ */

type Screen = 'tokens' | 'apps' | 'consent';
interface Variant { key: string; name: string; C: (p: ScreenProps<any>) => React.JSX.Element } // eslint-disable-line @typescript-eslint/no-explicit-any
const SCREENS: Record<Screen, { label: string; states: { key: string; label: string }[]; variants: Variant[] }> = {
  tokens: {
    label: '存取權杖',
    states: [{ key: 'list', label: '列表' }, { key: 'empty', label: '空' }, { key: 'create', label: '建立' }, { key: 'create-write', label: '建立（勾了寫入）' }, { key: 'reveal', label: '明文一次' }, { key: 'revoke', label: '撤銷' }, { key: 'recreate', label: '重新建立（A2）' }],
    variants: [
      { key: 'A2', name: '採用案：A＋C 的到期提示／重新建立＋寫入轉紅警告', C: TokensA2 },
      { key: 'A', name: '設定列＋全頁表單＋明文對話框', C: TokensA },
      { key: 'B', name: '表格＋側邊 sheet＋頂端一次性橫幅', C: TokensB },
      { key: 'C', name: '卡片＋用途優先三步驟', C: TokensC },
    ],
  },
  apps: {
    label: '已連結的應用',
    states: [{ key: 'list', label: '列表' }, { key: 'detail', label: '詳情（B）' }, { key: 'empty', label: '空' }, { key: 'revoke', label: '撤銷' }],
    variants: [
      { key: 'A', name: '展開列', C: AppsA },
      { key: 'B', name: '清單＋下鑽詳情', C: AppsB },
      { key: 'C', name: '權限矩陣', C: AppsC },
    ],
  },
  consent: {
    label: 'OAuth 同意頁',
    states: [{ key: 'write', label: '要求讀寫' }, { key: 'read', label: '只要求讀' }, { key: 'trips', label: '已選指定行程' }],
    variants: [
      { key: 'A', name: '單卡勾選', C: ConsentA },
      { key: 'B', name: '兩步驟', C: ConsentB },
      { key: 'C', name: '一句話摘要＋自訂', C: ConsentC },
    ],
  },
};

function PrototypeBar({ screen, variant, state, set }: { screen: Screen; variant: string; state: string; set: (k: string, v: string) => void }) {
  const def = SCREENS[screen];
  const idx = def.variants.findIndex((v) => v.key === variant);
  const go = (dlt: number) => set('variant', def.variants[(idx + dlt + def.variants.length) % def.variants.length]!.key);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!import.meta.env.DEV) return null;
  const btn = { border: 0, background: 'rgba(255,255,255,.14)', color: '#fff', font: 'inherit', cursor: 'pointer', padding: '3px 8px', borderRadius: 10 } as const;
  const on = { ...btn, background: '#fff', color: '#111' };
  return (
    <div data-testid="prototype-bar" style={{ position: 'fixed', left: '50%', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 96px)', transform: 'translateX(-50%)', zIndex: 10000, background: '#111', color: '#fff', borderRadius: 16, padding: '8px 10px', boxShadow: '0 6px 24px rgba(0,0,0,.35)', display: 'grid', gap: 6, width: 'max-content', maxWidth: 'calc(100vw - 16px)', fontSize: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
        {(Object.keys(SCREENS) as Screen[]).map((s) => <button key={s} style={s === screen ? on : btn} onClick={() => set('screen', s)}>{SCREENS[s].label}</button>)}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
        <button style={{ ...btn, background: 'transparent' }} onClick={() => go(-1)} aria-label="上一個變體">◀</button>
        <strong>{variant}</strong><span style={{ opacity: .85 }}>{def.variants[idx]?.name}</span>
        <button style={{ ...btn, background: 'transparent' }} onClick={() => go(1)} aria-label="下一個變體">▶</button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
        {def.states.map((s) => <button key={s.key} style={s.key === state ? on : btn} onClick={() => set('state', s.key)}>{s.label}</button>)}
      </div>
    </div>
  );
}

export default function ThirdPartyAccessPrototype() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const screen = (['tokens', 'apps', 'consent'].includes(sp.get('screen') ?? '') ? sp.get('screen') : 'tokens') as Screen;
  const def = SCREENS[screen];
  const v = def.variants.find((x) => x.key === (sp.get('variant') ?? 'A').toUpperCase()) ?? def.variants[0]!;
  const state = def.states.some((s) => s.key === sp.get('state')) ? sp.get('state')! : def.states[0]!.key;
  const step = Math.max(1, Math.min(3, Number(sp.get('step') ?? '1') || 1));
  const showBar = sp.get('bar') !== '0';
  const set = (k: string, val: string) => {
    const n = new URLSearchParams(sp);
    n.set(k, val);
    if (k === 'screen') { n.delete('variant'); n.delete('state'); }
    if (k !== 'step') n.delete('step');
    setSp(n, { replace: true });
  };
  useEffect(() => { document.title = `prototype · ${def.label} ${v.key}`; }, [def.label, v.key]);
  const props = useMemo(() => ({ state, step, go: (s: string) => set('state', s), back: () => navigate('/account') }), [state, step, sp]); // eslint-disable-line react-hooks/exhaustive-deps
  const Current = v.C;
  const body = <Current key={`${screen}-${v.key}-${state}-${step}`} {...props} />;
  return (
    <div data-testid="prototype-third-party-access" data-screen={screen} data-variant={v.key} data-state={state}>
      <style>{STYLES}</style>
      {screen === 'consent' ? <main className="tpo-shell"><style>{STYLES_CONSENT}</style>{body}</main> : body}
      {showBar && <PrototypeBar screen={screen} variant={v.key} state={state} set={set} />}
    </div>
  );
}
