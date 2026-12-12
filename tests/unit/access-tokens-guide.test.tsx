/**
 * 接入說明（#1778）：Bot 分頁清單下方收合的使用者說明。
 * 驗證：MCP 網址、依連線方式（登入授權、存取權杖）的說明與適合的 Bot、存取範圍的意思、有效期限、群組 bot 的風險。
 */
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AccessTokensGuideSections } from '../../src/components/access-tokens/AccessTokensGuide';

const MCP_URL = 'https://trip-planner-api-production.lean-lean.workers.dev/mcp';

function renderGuide() {
  return render(<MemoryRouter><AccessTokensGuideSections /></MemoryRouter>);
}

const section = (id: string) => screen.getByTestId(`access-token-guide-${id}`);

describe('接入說明頁', () => {
  it('依連線方式說明，不分特定工具：登入授權（OAuth）與存取權杖兩段，各舉例適合的 Bot', () => {
    renderGuide();
    expect(screen.getByTestId('access-token-guide-mcp-url').textContent).toBe(MCP_URL);
    const oauth = section('oauth');
    expect(within(oauth).getByRole('heading', { name: '登入授權（OAuth）' })).toBeTruthy();
    expect(oauth.textContent).toContain('例如 Claude、ChatGPT');
    expect(oauth.textContent).toContain('不用複製權杖');
    expect(within(oauth).getByRole('link', { name: '我的 Bot' }).getAttribute('href')).toBe('/bot');
    const token = section('token');
    expect(within(token).getByRole('heading', { name: '存取權杖' })).toBeTruthy();
    expect(token.textContent).toContain('例如 MuseBot、群組聊天 bot、自己寫的腳本');
    expect(within(token).getByTestId('access-token-guide-header').textContent).toBe('Authorization: Bearer <你的存取權杖>');
    for (const id of ['musebot', 'claude', 'claude-code']) expect(screen.queryByTestId(`access-token-guide-${id}`)).toBeNull();
    expect(document.body.textContent).not.toContain('claude mcp add');
  });

  it('存取權杖附一份標示「範例」的常見 mcp.json 格式（url＋Authorization header）', () => {
    renderGuide();
    const token = section('token');
    expect(token.textContent).toContain('範例');
    const json = JSON.parse(within(token).getByTestId('access-token-guide-mcp-json').textContent ?? '');
    expect(json).toEqual({ mcpServers: { tripline: { url: MCP_URL, headers: { Authorization: 'Bearer <你的存取權杖>' } } } });
  });

  it('列出每個存取範圍的意思、與成員角色取交集，以及第三方看不到的資料', async () => {
    renderGuide();
    const scopes = await screen.findByTestId('access-token-guide-scopes');
    for (const [label, desc] of [
      ['查看行程', '讀取行程、景點與筆記'],
      ['修改行程', '新增、編輯、移動景點與行程內容'],
      ['刪除行程', '刪除景點與整個行程'],
      ['管理成員、邀請與分享連結', '加入或移除旅伴、寄送邀請、建立或關閉分享連結'],
      ['查看收藏', '讀取你收藏的地點'],
      ['修改收藏', '新增、移除收藏'],
    ]) {
      expect(within(scopes).getByText(label)).toBeTruthy();
      expect(within(scopes).getByText(desc)).toBeTruthy();
    }
    expect(scopes.textContent).toContain('角色取交集');
    expect(scopes.textContent).toContain('其他成員的 email 與緊急聯絡人電話');
  });

  it('有效期限：預設 30 天、最長 90 天、閒置 90 天失效', async () => {
    renderGuide();
    const expiry = await screen.findByTestId('access-token-guide-expiry');
    expect(expiry.textContent).toContain('預設 30 天');
    expect(expiry.textContent).toContain('最長 90 天');
    expect(expiry.textContent).toContain('連續 90 天沒有使用');
  });

  it('群組 bot 的風險：群組成員都能用你的身分', async () => {
    renderGuide();
    const risk = await screen.findByTestId('access-token-guide-group-risk');
    expect(risk.textContent).toContain('填進群組 bot，等於讓群組成員使用你的權限');
    expect(risk.textContent).toContain('只勾「查看行程」');
  });
});
