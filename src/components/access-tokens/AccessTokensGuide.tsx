/**
 * 接入說明（#1778）——Route: /account/access-tokens/guide（由 AccessTokensPage 的 /* 承接，沿用它的 tp-at-* 樣式）。
 *
 * 給使用者看的第三方工具設定方式：MuseBot（存取權杖）、Claude 連接器（OAuth）、Claude Code（OAuth 或存取權杖），
 * 加上存取範圍的意思、有效期限與群組 bot 的風險。事實來源：ADR-0014 與 2026-12-11 研究報告；詞彙依 GLOSSARY「第三方存取」。
 * 存取範圍文案、網址與指令都取自 lib，和建立表單、明文對話框同一份，不在這裡另寫。
 */
import { Link } from 'react-router-dom';
import {
  ACCESS_TOKEN_DEFAULT_DAYS,
  ACCESS_TOKEN_IDLE_DAYS,
  ACCESS_TOKEN_MAX_DAYS,
  ACCESS_TOKEN_SOON_DAYS,
  CLAUDE_CODE_OAUTH_COMMAND,
  GROUP_WARNING,
  PUBLIC_MCP_URL,
  TOKEN_PLACEHOLDER,
  claudeCodeTokenCommand,
  museBotMcpJson,
} from '../../lib/accessTokens';
import { ACCESS_SCOPE_OPTIONS, INTERSECTION_NOTE } from '../../lib/accessScopes';
import TitleBar from '../shell/TitleBar';

export const ACCESS_TOKENS_GUIDE_STYLES = `
.tp-at-guide-body { padding: 16px 20px; font-size: var(--font-size-footnote); line-height: 1.65; }
.tp-at-guide-body > * + * { margin-top: 10px; }
.tp-at-guide-body p, .tp-at-guide-body ol, .tp-at-guide-body ul { margin-bottom: 0; }
.tp-at-guide-body ol, .tp-at-guide-body ul { padding-left: 1.4em; }
.tp-at-guide-body li + li { margin-top: 4px; }
.tp-at-guide-body a { color: inherit; text-decoration: underline; }
.tp-at-guide-body code { overflow-wrap: anywhere; }
.tp-at-guide-body .tp-at-code { margin-top: 6px; }
.tp-at-guide-scopes { list-style: none; padding: 0 !important; }
.tp-at-guide-scopes li { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
.tp-at-guide-scopes li + li { margin-top: 8px; }
`;

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="tp-at-section" id={`access-token-guide-${id}`} aria-labelledby={`access-token-guide-${id}-h`} data-testid={`access-token-guide-${id}`}>
      <div className="tp-at-section-h"><h2 id={`access-token-guide-${id}-h`}>{title}</h2></div>
      <div className="tp-at-guide-body">{children}</div>
    </section>
  );
}

function Code({ children, testId, block = false }: { children: string; testId: string; block?: boolean }) {
  return (
    <div className={`tp-at-code${block ? ' is-block' : ''}`}>
      {block ? <pre data-testid={testId}>{children}</pre> : <code data-testid={testId}>{children}</code>}
    </div>
  );
}

export function AccessTokensGuideSections() {
  return (
    <>
      <Section id="url" title="公開 MCP 網址">
        <p>每種工具都填這個網址：</p>
        <Code testId="access-token-guide-mcp-url">{PUBLIC_MCP_URL}</Code>
        <p>存取權杖與 OAuth 授權都只能用在這個網址，不能拿來呼叫 Tripline 其他 API。</p>
      </Section>

      <Section id="musebot" title="MuseBot（存取權杖）">
        <ol>
          <li>在 Bot 分頁按「接上新的 Bot」建立一組存取權杖，複製只顯示一次的明文。</li>
          <li>把下面這段加進 MuseBot 的 <code>mcp.json</code>，把 <code>{TOKEN_PLACEHOLDER}</code> 換成剛才複製的明文。建立完成的對話框也有填好權杖的版本可以直接複製。</li>
        </ol>
        <Code testId="access-token-guide-musebot-json" block>{museBotMcpJson(TOKEN_PLACEHOLDER)}</Code>
        <p>MuseBot 會把 <code>headers</code> 帶在每個請求上。權杖以明文存在 <code>mcp.json</code>，請只讓信任的人存取那台主機與設定檔。</p>
      </Section>

      <Section id="claude" title="Claude 連接器（OAuth）">
        <ol>
          <li>在 Claude 的連接器設定新增自訂連接器，網址填 <code>{PUBLIC_MCP_URL}</code>，不必填 client ID 或 secret。</li>
          <li>連線時會開啟 Tripline 的授權頁：登入後確認要給的存取範圍與行程範圍，按同意。</li>
        </ol>
        <p>這條路走 OAuth，不需要存取權杖。授權過的工具在<Link to="/bot">我的 Bot</Link>查看與撤銷。</p>
      </Section>

      <Section id="claude-code" title="Claude Code（OAuth 或存取權杖）">
        <p>用 OAuth：加入後在 Claude Code 輸入 <code>/mcp</code>，依提示開瀏覽器登入 Tripline 並同意。</p>
        <Code testId="access-token-guide-claude-code-oauth">{CLAUDE_CODE_OAUTH_COMMAND}</Code>
        <p>或用存取權杖：以 <code>--header</code> 帶上，把 <code>{TOKEN_PLACEHOLDER}</code> 換成明文。</p>
        <Code testId="access-token-guide-claude-code-token">{claudeCodeTokenCommand(TOKEN_PLACEHOLDER)}</Code>
      </Section>

      <Section id="scopes" title="存取範圍">
        <p>建立存取權杖或在授權頁同意時，勾選要給第三方工具的上限：</p>
        <ul className="tp-at-guide-scopes">
          {ACCESS_SCOPE_OPTIONS.map((s) => (
            <li key={s.key}>
              <span className={`tp-at-pill${s.write ? ' is-write' : ''}`} title={s.key}>{s.label}</span>
              <span>{s.desc}</span>
            </li>
          ))}
        </ul>
        <p>{INTERSECTION_NOTE}</p>
        <p>行程範圍可選「全部行程」（含之後新建或加入的行程）或「指定行程」。</p>
        <p>第三方工具看不到其他成員的 email 與緊急聯絡人電話，只看得到顯示名稱；你自己的資料照常提供。</p>
      </Section>

      <Section id="expiry" title="有效期限">
        <ul>
          <li>存取權杖預設 {ACCESS_TOKEN_DEFAULT_DAYS} 天到期，最長 {ACCESS_TOKEN_MAX_DAYS} 天，不能設成永不過期。</li>
          <li>連續 {ACCESS_TOKEN_IDLE_DAYS} 天沒有使用會自動失效。</li>
          <li>剩 {ACCESS_TOKEN_SOON_DAYS} 天內會標「即將到期」，可在「我的 Bot」的詳情頁按「重新建立」，用同一組設定建立新的，再把新明文換進工具設定。</li>
          <li>撤銷立即失效，無法復原。</li>
        </ul>
      </Section>

      <Section id="group-risk" title="群組 bot 的風險">
        <div className="tp-at-warn is-danger">
          <span className="tp-at-warn-icon" aria-hidden="true">!</span>
          <div>
            <b>{GROUP_WARNING}</b>
            群組裡任何人都能透過 bot 用你的身分操作，Tripline 分不出是誰下的指令。勾了會改動資料的存取範圍，群組成員就能改動或刪除你的行程。
          </div>
        </div>
        <ul>
          <li>給群組 bot 用時，只勾「查看行程」，行程範圍選「指定行程」。</li>
          <li>每個 bot 各建一組存取權杖，不再使用或懷疑外流就立刻撤銷。</li>
        </ul>
      </Section>
    </>
  );
}

export default function AccessTokensGuide({ onBack }: { onBack: () => void }) {
  return (
    <div className="tp-at-shell" data-testid="access-token-guide">
      <TitleBar title="接入說明" back={onBack} />
      <div className="tp-at-inner">
        <p className="tp-at-lead">讓 MuseBot、Claude 這類第三方工具透過公開 MCP 以你的身分存取行程。只能帶固定 header 的工具用存取權杖；支援 OAuth 登入的工具直接登入授權，不必建立存取權杖。</p>

        <AccessTokensGuideSections />
      </div>
    </div>
  );
}
