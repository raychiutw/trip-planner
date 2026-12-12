import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useMyBots } from '../hooks/useMyBots';
import { useMyTrips, type MyTrip } from '../hooks/useMyTrips';
import { daysUntil, formatExpiryDate, formatLastUsed } from '../lib/accessTokens';
import { isWriteScope, scopeDescription, scopeLabel } from '../lib/accessScopes';
import { MY_BOT_KIND_LABEL, botRecreatePath, formatGrantedAt, isExpiringSoon, revokeConfirmMessage, type MyBot } from '../lib/myBots';
import { routes } from '../lib/routes';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import ErrorBanner from '../components/shared/ErrorBanner';
import ConfirmModal from '../components/shared/ConfirmModal';
import { ACCESS_TOKENS_STYLES } from '../components/access-tokens/accessTokensStyles';
import { MY_BOTS_STYLES } from '../components/my-bots/myBotsStyles';

function tripLabel(id: string, trips: MyTrip[] | undefined): string {
  const trip = trips?.find((t) => t.tripId === id);
  return trip?.title || trip?.name || id;
}

function Detail({ bot, trips, onRevoke }: { bot: MyBot; trips: MyTrip[] | undefined; onRevoke: () => void }) {
  const soon = isExpiringSoon(bot);
  const granted = bot.kind === 'oauth' ? formatGrantedAt(bot.app.granted_at) : null;
  return (
    <>
      {soon && bot.kind === 'token' && (
        <div className="tp-at-warn tp-mybot-warn" role="note" data-testid="my-bot-expiring">
          <span className="tp-at-warn-icon" aria-hidden="true">!</span>
          <div>
            <b>即將到期</b>
            還有 {Math.max(0, daysUntil(bot.token.expiresAt))} 天就到期，到期後 Bot 就不能再存取你的行程。可以按「重新建立」用同樣的設定建立新的一組，再換進工具的設定。
          </div>
        </div>
      )}
      <section className="tp-at-section" aria-label="基本資料">
        <dl className="tp-mybot-dl">
          <dt>類型</dt>
          <dd className="tp-at-name">
            <span className="tp-at-pill">{MY_BOT_KIND_LABEL[bot.kind]}</span>
            {soon && <span className="tp-at-badge-soon">即將到期</span>}
          </dd>
          {bot.kind === 'token' ? (
            <>
              <dt>到期日</dt>
              <dd>{formatExpiryDate(new Date(bot.token.expiresAt))}</dd>
              <dt>最後使用</dt>
              <dd>{formatLastUsed(bot.token.lastUsedAt)}</dd>
              <dt>權杖結尾</dt>
              <dd>…{bot.token.tokenHint}</dd>
            </>
          ) : (
            <>
              {bot.app.app_description && (
                <>
                  <dt>說明</dt>
                  <dd>{bot.app.app_description}</dd>
                </>
              )}
              <dt>授權於</dt>
              <dd>{granted ?? '未知'}</dd>
            </>
          )}
        </dl>
      </section>

      <section className="tp-at-section" aria-labelledby="my-bot-scopes-h">
        <div className="tp-at-section-h"><h2 id="my-bot-scopes-h">存取範圍</h2></div>
        <ul className="tp-mybot-list" data-testid="my-bot-scopes">
          {bot.scopes.length === 0 && <li>無</li>}
          {bot.scopes.map((s) => (
            <li key={s}>
              <span className={`tp-at-pill${isWriteScope(s) ? ' is-write' : ''}`} title={s}>{scopeLabel(s)}</span>
              {scopeDescription(s) && <span className="tp-mybot-desc">{scopeDescription(s)}</span>}
            </li>
          ))}
        </ul>
      </section>

      {bot.tripRange && (
        <section className="tp-at-section" aria-labelledby="my-bot-trips-h">
          <div className="tp-at-section-h"><h2 id="my-bot-trips-h">行程範圍</h2></div>
          <ul className="tp-mybot-list" data-testid="my-bot-trips">
            {bot.tripRange.kind === 'all'
              ? <li><span>全部行程</span><span className="tp-mybot-desc">包含之後新建或加入的行程</span></li>
              : bot.tripRange.tripIds.map((id) => <li key={id}>{tripLabel(id, trips)}</li>)}
          </ul>
        </section>
      )}

      <div className="tp-mybot-actions">
        {bot.kind === 'token' && <Link className="tp-btn" to={botRecreatePath(bot.id)} data-testid="my-bot-recreate">重新建立</Link>}
        <button type="button" className="tp-btn tp-btn-destructive" onClick={onRevoke} data-testid="my-bot-revoke">撤銷</button>
      </div>
    </>
  );
}

export default function MyBotDetailPage() {
  const { user } = useRequireAuth();
  const navigate = useNavigate();
  const { kind, id } = useParams();
  const { bots, error, revoke } = useMyBots(!!user);
  const { trips } = useMyTrips(user?.id);
  const [confirming, setConfirming] = useState(false);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const bot = bots?.find((b) => b.kind === kind && b.id === id);
  const backToList = () => navigate(routes.bot());

  async function confirmRevoke() {
    if (!bot) return;
    setRevokeError(null);
    setRevokeBusy(true);
    try {
      await revoke(bot);
      setConfirming(false);
      navigate(routes.bot(), { replace: true });
    } catch {
      setRevokeError('撤銷失敗，請重試。');
      setRevokeBusy(false);
    }
  }

  if (!user) return null;

  const main = (
    <div className="tp-at-shell" data-testid="my-bot-detail">
      <TitleBar title={bot?.name ?? 'Bot'} back={backToList} backLabel="返回我的 Bot" />
      <div className="tp-at-inner">
        {error && <ErrorBanner message={error} testId="my-bot-error" />}
        {bots === null && !error && <div className="tp-at-loading">載入中…</div>}
        {bots !== null && !bot && (
          <div className="tp-at-section">
            <div className="tp-at-empty" data-testid="my-bot-not-found">
              <h3>找不到這個 Bot</h3>
              <p>它可能已經撤銷或到期了。</p>
              <Link className="tp-btn" to={routes.bot()}>回到我的 Bot</Link>
            </div>
          </div>
        )}
        {bot && <Detail bot={bot} trips={trips} onRevoke={() => { setRevokeError(null); setConfirming(true); }} />}
      </div>
    </div>
  );

  return (
    <>
      <style>{ACCESS_TOKENS_STYLES + MY_BOTS_STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={true} />} />
      <ConfirmModal
        open={confirming && !!bot}
        title={bot ? `撤銷「${bot.name}」？` : ''}
        message={bot ? revokeConfirmMessage(bot.name) : ''}
        warning={revokeError ?? undefined}
        confirmLabel="撤銷"
        cancelLabel="取消"
        busy={revokeBusy}
        onConfirm={() => void confirmRevoke()}
        onCancel={() => { setRevokeError(null); setConfirming(false); }}
      />
    </>
  );
}
