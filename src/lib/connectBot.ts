import { publicMcpUrl } from './accessTokens';

export type ConnectMode = 'oauth' | 'token';

export const TOKEN_STEPS = ['scopes', 'trips', 'details', 'done'] as const;
export type TokenStep = (typeof TOKEN_STEPS)[number];
export type ConnectStep = 'mode' | 'oauth' | TokenStep;

export const TOKEN_STEP_LABEL: Record<TokenStep, string> = {
  scopes: '存取範圍',
  trips: '行程範圍',
  details: '名稱與到期日',
  done: '完成',
};

export const PASTE_REMINDER = '存取權杖請貼進 Bot 的連線設定欄位，不要直接貼進對話或提示詞。';

/** 網址取自當下環境（getter，呼叫時才組）。 */
export const BOT_TEXT: Record<ConnectMode, string> = {
  get token() {
    return `請幫我把 Tripline（旅遊行程規劃服務）加成 MCP 連線（Streamable HTTP）。

網址：${publicMcpUrl()}
驗證方式：每個請求帶 HTTP header「Authorization: Bearer <在設定畫面填入你的存取權杖>」

${PASTE_REMINDER}我不會在對話裡給你存取權杖。
請告訴我在你的設定裡，網址和存取權杖分別要填在哪個欄位；如果你不支援帶 header 的連線，也請直接告訴我。`;
  },
  get oauth() {
    return `請幫我把 Tripline（旅遊行程規劃服務）加成 MCP 連線。

網址：${publicMcpUrl()}
連線時會要求登入 Tripline，由我在跳出的頁面登入並同意權限。
請告訴我在你的設定裡，這個網址要加在哪裡。`;
  },
};
