/**
 * 接入說明（#1778）——Bot 分頁清單下方的收合區塊（#1798），沿用 tp-at-* 樣式。
 *
 * 給使用者看的連線方式：登入授權（OAuth）與存取權杖，各舉例適合的 Bot，
 * 加上存取範圍的意思、有效期限與群組 bot 的風險。事實來源：ADR-0014 與 2026-12-11 研究報告；詞彙依 GLOSSARY「第三方存取」。
 * 存取範圍文案、網址與指令都取自 lib，和建立表單、明文對話框同一份，不在這裡另寫。
 */
import { Link } from 'react-router-dom';
import {
  ACCESS_TOKEN_DEFAULT_DAYS,
  ACCESS_TOKEN_IDLE_DAYS,
  ACCESS_TOKEN_MAX_DAYS,
  ACCESS_TOKEN_SOON_DAYS,
  GROUP_WARNING,
  PUBLIC_MCP_URL,
  TOKEN_PLACEHOLDER,
  museBotMcpJson,
} from '../../lib/accessTokens';
import { ACCESS_SCOPE_OPTIONS, INTERSECTION_NOTE } from '../../lib/accessScopes';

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
        <p>兩種連線方式都填這個網址：</p>
        <Code testId="access-token-guide-mcp-url">{PUBLIC_MCP_URL}</Code>
        <p>登入授權與存取權杖都只能用在這個網址，不能拿來呼叫 Tripline 其他 API。</p>
      </Section>

      <Section id="oauth" title="登入授權（OAuth）">
        <p>在 Bot 那邊用 Tripline 帳號登入並同意權限，不用複製權杖。適合支援 MCP 登入授權的 AI 助理，例如 Claude、ChatGPT。</p>
        <ol>
          <li>在 Bot 的連接器或 MCP 設定加入上面的網址，不必填 client ID 或 secret。</li>
          <li>Bot 會開啟 Tripline 的登入頁：登入後確認要給的存取範圍與行程範圍，按同意。</li>
          <li>授權完成後，它會出現在<Link to="/bot">我的 Bot</Link>，可隨時查看與撤銷。</li>
        </ol>
      </Section>

      <Section id="token" title="存取權杖">
        <p>建立一組權杖，貼進 Bot 設定的 Authorization header。適合只能填固定 header 的 Bot 或自動化工具，例如 MuseBot、群組聊天 bot、自己寫的腳本。</p>
        <ol>
          <li>在 Bot 分頁按「接上新的 Bot」建立一組存取權杖，複製只顯示一次的明文。</li>
          <li>在 Bot 的 MCP 設定填上面的網址，並在每個請求帶這個 header，把 <code>{TOKEN_PLACEHOLDER}</code> 換成剛才複製的明文：</li>
        </ol>
        <Code testId="access-token-guide-header">{`Authorization: Bearer ${TOKEN_PLACEHOLDER}`}</Code>
        <p>範例：常見的 <code>mcp.json</code> 格式（實際欄位以你的 Bot 說明為準）。</p>
        <Code testId="access-token-guide-mcp-json" block>{museBotMcpJson(TOKEN_PLACEHOLDER)}</Code>
        <p>權杖以明文存在 Bot 的設定裡，請只讓信任的人存取那台主機與設定檔。</p>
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
          <li>剩 {ACCESS_TOKEN_SOON_DAYS} 天內會標「即將到期」，可在「我的 Bot」的詳情頁按「重新建立」，用同一組設定建立新的，再把新明文換進 Bot 設定。</li>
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
