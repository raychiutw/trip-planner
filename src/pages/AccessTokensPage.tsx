/**
 * AccessTokensPage — 存取權杖（ADR-0014、#1769；版面為 #1766 owner 簽核的變體 A2）
 *
 * Route: /account/access-tokens/*
 *   /account/access-tokens       列表（每列有到期進度條；剩 7 天內提供「重新建立」）＋撤銷確認
 *   /account/access-tokens/guide 接入說明（#1778，AccessTokensGuide）
 *   /account/access-tokens/new   轉到 /bot/connect
 * 建立與「重新建立」都走 /bot/connect（ConnectBotPage）。
 *
 * api 的列表只回有效的權杖（已撤銷、已到期、閒置失效的都不回），所以 A2 原型的「已到期」列在正式頁不會出現。
 * 詞彙依 GLOSSARY「第三方存取」。
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { components } from '../api/schema';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useMyTrips } from '../hooks/useMyTrips';
import { typedApi, unwrap } from '../lib/api/typed';
import {
  ACCESS_TOKEN_LIMIT,
  ACCESS_TOKEN_MAX_DAYS,
  ACCESS_TOKEN_SOON_DAYS,
  DAY_MS,
  daysUntil,
  formatExpiryDate,
  formatLastUsed,
} from '../lib/accessTokens';
import { isWriteScope, scopeLabel } from '../lib/accessScopes';
import { routes } from '../lib/routes';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import TitleBarPrimaryAction from '../components/shell/TitleBarPrimaryAction';
import ErrorBanner from '../components/shared/ErrorBanner';
import ConfirmModal from '../components/shared/ConfirmModal';
import AccessTokensGuide, { ACCESS_TOKENS_GUIDE_STYLES } from '../components/access-tokens/AccessTokensGuide';
import { ACCESS_TOKENS_STYLES } from '../components/access-tokens/accessTokensStyles';

type AccessToken = components['schemas']['Account_AccessToken'];

const BASE = routes.accountAccessTokens();
const GUIDE = `${BASE}/guide`;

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
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const subPath = location.pathname.replace(/\/+$/, '');
  const creating = subPath === `${BASE}/new`;
  const guide = subPath === GUIDE;
  const onList = !creating && !guide;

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

  const goCreate = (from?: string) => navigate(routes.botConnect(from));
  const target = visible?.find((t) => t.id === revokingId);

  if (!user) return null;

  if (creating) return <Navigate to={routes.botConnect()} replace />;

  const main = guide ? <AccessTokensGuide onBack={() => navigate(BASE)} /> : (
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
      <style>{guide ? ACCESS_TOKENS_STYLES + ACCESS_TOKENS_GUIDE_STYLES : ACCESS_TOKENS_STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={true} />} />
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
