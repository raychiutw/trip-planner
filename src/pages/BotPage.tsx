import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useMyBots } from '../hooks/useMyBots';
import { routes } from '../lib/routes';
import { formatExpiryDate, formatLastUsed } from '../lib/accessTokens';
import {
  BOT_CONNECT_PATH,
  MY_BOT_KIND_LABEL,
  formatGrantedAt,
  isExpiringSoon,
  myBotPath,
  permissionSummary,
  tripRangeSummary,
  type MyBot,
} from '../lib/myBots';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import AccountCircle from '../components/shell/AccountCircle';
import Icon from '../components/shared/Icon';
import ErrorBanner from '../components/shared/ErrorBanner';
import { AccessTokensGuideSections, ACCESS_TOKENS_GUIDE_STYLES } from '../components/access-tokens/AccessTokensGuide';
import { ACCESS_TOKENS_STYLES } from '../components/access-tokens/accessTokensStyles';
import { MY_BOTS_STYLES } from '../components/my-bots/myBotsStyles';

const SCOPED_STYLES = `
.tp-bot-intro { padding: 20px; }
.tp-bot-intro h2 { margin: 0 0 6px; font-size: var(--font-size-title3); font-weight: 700; }
.tp-bot-intro p { margin: 0; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.6; max-width: 64ch; }
.tp-bot-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.tp-bot-actions .tp-btn { text-decoration: none; }
`;

function BotRow({ bot }: { bot: MyBot }) {
  const permissions = permissionSummary(bot.scopes);
  const granted = bot.kind === 'oauth' ? formatGrantedAt(bot.app.granted_at) : null;
  return (
    <Link className="tp-at-row tp-mybot-row" to={myBotPath(bot)} data-testid={`my-bot-${bot.kind}-${bot.id}`}>
      <div className="tp-at-main">
        <div className="tp-at-name">
          {bot.name}
          <span className="tp-at-pill">{MY_BOT_KIND_LABEL[bot.kind]}</span>
          {isExpiringSoon(bot) && <span className="tp-at-badge-soon">即將到期</span>}
        </div>
        <div className="tp-at-meta tp-mybot-summary">
          <span>{permissions.length > 0 ? permissions.join('、') : '不能存取行程'}</span>
          {bot.tripRange && <span>{tripRangeSummary(bot.tripRange)}</span>}
        </div>
        <div className="tp-at-meta">
          {bot.kind === 'token' ? (
            <>
              <span>最後使用：{formatLastUsed(bot.token.lastUsedAt)}</span>
              <span>{formatExpiryDate(new Date(bot.token.expiresAt))} 到期</span>
            </>
          ) : (
            <span>{granted ? `授權於 ${granted}` : '授權時間未知'}</span>
          )}
        </div>
      </div>
      <span className="tp-mybot-chevron"><Icon name="chevron-right" /></span>
    </Link>
  );
}

function MyBots() {
  const { bots, error } = useMyBots(true);
  return (
    <section className="tp-at-section" aria-labelledby="my-bots-h" data-testid="my-bots">
      <div className="tp-at-section-h">
        <div className="tp-mybot-title">
          <h2 id="my-bots-h">我的 Bot</h2>
          {bots && bots.length > 0 && <span className="tp-at-count">{bots.length} 個</span>}
        </div>
        <Link className="tp-btn tp-btn-primary" to={BOT_CONNECT_PATH} data-testid="my-bots-connect">接上新的 Bot</Link>
      </div>
      {error && <div className="tp-mybot-error"><ErrorBanner message={error} testId="my-bots-error" /></div>}
      {bots === null && !error && <div className="tp-at-loading" data-testid="my-bots-loading">載入中…</div>}
      {bots !== null && bots.length === 0 && (
        <div className="tp-at-empty" data-testid="my-bots-empty">
          <h3>還沒有接上任何 Bot</h3>
          <p>按「接上新的 Bot」，選你要用的工具，照步驟設定好，它就會出現在這裡。</p>
        </div>
      )}
      {bots?.map((b) => <BotRow key={`${b.kind}:${b.id}`} bot={b} />)}
    </section>
  );
}

function CollapsedGuide() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="tp-at-section">
        <button type="button" className="tp-mybot-disclosure" aria-expanded={open} aria-controls="bot-guide" onClick={() => setOpen((o) => !o)} data-testid="bot-guide-toggle">
          <span>接入說明</span>
          <Icon name="chevron-right" />
        </button>
      </div>
      <div id="bot-guide" hidden={!open}>
        {open && <AccessTokensGuideSections />}
      </div>
    </>
  );
}

export default function BotPage() {
  const { user } = useCurrentUser();

  const main = (
    <div className="tp-at-shell" data-testid="bot-page">
      <TitleBar title="Bot" account={<AccountCircle />} />
      <div className="tp-at-inner">
        {user ? (
          <>
            <MyBots />
            <CollapsedGuide />
          </>
        ) : (
          <>
            <section className="tp-at-section tp-bot-intro" aria-labelledby="bot-intro-h" data-testid="bot-intro">
              <h2 id="bot-intro-h">讓你的 Bot 管理行程</h2>
              <p>Tripline 不內建 AI。把 MuseBot、Claude 這類 Bot 接上公開 MCP，它就能以你的身分查看與編輯行程、做健檢、整理筆記，改動立即生效。</p>
              {user === null && (
                <div className="tp-bot-actions">
                  <Link className="tp-btn tp-btn-primary" to={`${routes.login()}?redirect_after=${encodeURIComponent(routes.bot())}`}>登入</Link>
                </div>
              )}
            </section>
            <AccessTokensGuideSections />
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      <style>{ACCESS_TOKENS_STYLES + ACCESS_TOKENS_GUIDE_STYLES + MY_BOTS_STYLES + SCOPED_STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={user != null} />} />
    </>
  );
}
