/**
 * BotPage — root tab「Bot」（#1791、ADR-0015）。Route: /bot
 *
 * Tripline 不自己跑 AI，AI 工作交給使用者的 Bot 透過公開 MCP 直接讀寫。
 * 最上方說明卡＋主要動作（登入：建立存取權杖、用 Claude 連接；未登入：登入），下方沿用接入說明（AccessTokensGuideSections）。
 */
import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { routes } from '../lib/routes';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import AccountCircle from '../components/shell/AccountCircle';
import { AccessTokensGuideSections, ACCESS_TOKENS_GUIDE_STYLES } from '../components/access-tokens/AccessTokensGuide';
import { ACCESS_TOKENS_STYLES } from '../components/access-tokens/accessTokensStyles';

const CLAUDE_SECTION_ID = 'access-token-guide-claude';

const SCOPED_STYLES = `
.tp-bot-intro { padding: 20px; }
.tp-bot-intro h2 { margin: 0 0 6px; font-size: var(--font-size-title3); font-weight: 700; }
.tp-bot-intro p { margin: 0; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.6; max-width: 64ch; }
.tp-bot-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.tp-bot-actions .tp-btn { text-decoration: none; }
`;

function scrollToClaudeSection(e: MouseEvent<HTMLAnchorElement>) {
  const target = document.getElementById(CLAUDE_SECTION_ID);
  if (!target) return;
  e.preventDefault();
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

export default function BotPage() {
  const { user } = useCurrentUser();

  const main = (
    <div className="tp-at-shell" data-testid="bot-page">
      <TitleBar title="Bot" account={<AccountCircle />} />
      <div className="tp-at-inner">
        <section className="tp-at-section tp-bot-intro" aria-labelledby="bot-intro-h" data-testid="bot-intro">
          <h2 id="bot-intro-h">讓你的 Bot 管理行程</h2>
          <p>Tripline 不內建 AI。把 MuseBot、Claude 這類 Bot 接上公開 MCP，它就能以你的身分查看與編輯行程、做健檢、整理筆記，改動立即生效。</p>
          {user === null ? (
            <div className="tp-bot-actions">
              <Link className="tp-btn tp-btn-primary" to={`${routes.login()}?redirect_after=${encodeURIComponent(routes.bot())}`}>登入</Link>
            </div>
          ) : user ? (
            <div className="tp-bot-actions">
              <Link className="tp-btn tp-btn-primary" to={`${routes.accountAccessTokens()}/new`}>建立存取權杖</Link>
              <a className="tp-btn" href={`#${CLAUDE_SECTION_ID}`} onClick={scrollToClaudeSection}>用 Claude 連接</a>
            </div>
          ) : null}
        </section>
        {user && <AccessTokensGuideSections />}
      </div>
    </div>
  );

  return (
    <>
      <style>{ACCESS_TOKENS_STYLES + ACCESS_TOKENS_GUIDE_STYLES + SCOPED_STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={user != null} />} />
    </>
  );
}
