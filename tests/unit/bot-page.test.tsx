/**
 * Bot 頁（#1791、ADR-0015）：聊天頁退場後的 root tab。
 * 最上方「讓你的 Bot 管理行程」說明卡；登入時兩個主要動作（建立存取權杖、用 Claude 連接），未登入只有說明與登入。
 * 下方沿用接入說明的內容。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { CurrentUser } from '../../src/hooks/useCurrentUser';

const auth = vi.hoisted(() => ({ user: undefined as CurrentUser | null | undefined }));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: auth.user, reload: () => {} }),
}));

import BotPage from '../../src/pages/BotPage';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const USER: CurrentUser = { id: 'u1', email: 'u@x.com', emailVerified: true, displayName: 'Ray', avatarUrl: null, createdAt: '' };

function renderBot() {
  return render(
    <MemoryRouter initialEntries={['/bot']}>
      <Routes>
        <Route path="/bot" element={<BotPage />} />
        <Route path="/login" element={<div data-testid="login-page" />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  __clearMyTripsCache();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }))));
});
afterEach(() => vi.unstubAllGlobals());

describe('Bot 頁', () => {
  it('登入：說明卡有「建立存取權杖」與「用 Claude 連接」兩個主要動作，沒有登入', () => {
    auth.user = USER;
    renderBot();
    expect(screen.getByRole('heading', { level: 1, name: 'Bot' })).toBeTruthy();
    const intro = screen.getByTestId('bot-intro');
    expect(within(intro).getByRole('heading', { name: '讓你的 Bot 管理行程' })).toBeTruthy();
    expect(within(intro).getByRole('link', { name: '建立存取權杖' }).getAttribute('href')).toBe('/account/access-tokens/new');
    expect(within(intro).getByRole('link', { name: '用 Claude 連接' }).getAttribute('href')).toBe('#access-token-guide-claude');
    expect(within(intro).queryByRole('link', { name: '登入' })).toBeNull();
  });

  it('登入：「用 Claude 連接」捲到接入說明的 Claude 連接器（OAuth）段', () => {
    auth.user = USER;
    renderBot();
    const target = document.getElementById('access-token-guide-claude');
    expect(target?.textContent).toContain('Claude 連接器（OAuth）');
    const scrollIntoView = vi.fn();
    target!.scrollIntoView = scrollIntoView;
    fireEvent.click(screen.getByRole('link', { name: '用 Claude 連接' }));
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it('登入：下方沿用接入說明（公開 MCP 網址、MuseBot、存取範圍、群組 bot 的風險）', () => {
    auth.user = USER;
    renderBot();
    for (const id of ['url', 'musebot', 'claude', 'claude-code', 'scopes', 'expiry', 'group-risk']) {
      expect(screen.getByTestId(`access-token-guide-${id}`)).toBeTruthy();
    }
  });

  it('未登入：說明卡只有登入（登入後回到 Bot 頁），沒有需要登入的動作', () => {
    auth.user = null;
    renderBot();
    const intro = screen.getByTestId('bot-intro');
    expect(within(intro).getByRole('heading', { name: '讓你的 Bot 管理行程' })).toBeTruthy();
    expect(within(intro).getByRole('link', { name: '登入' }).getAttribute('href')).toBe('/login?redirect_after=%2Fbot');
    expect(screen.queryByRole('link', { name: '建立存取權杖' })).toBeNull();
    expect(screen.queryByRole('link', { name: '用 Claude 連接' })).toBeNull();
    expect(screen.queryByTestId('login-page')).toBeNull();
  });

  it('未登入：說明卡與登入鈕之下也顯示完整接入說明', () => {
    auth.user = null;
    renderBot();
    const intro = screen.getByTestId('bot-intro');
    for (const id of ['url', 'musebot', 'claude', 'claude-code', 'scopes', 'expiry', 'group-risk']) {
      const section = screen.getByTestId(`access-token-guide-${id}`);
      expect(intro.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('確認登入中不先畫未登入的登入鈕', () => {
    auth.user = undefined;
    renderBot();
    expect(screen.queryByRole('link', { name: '登入' })).toBeNull();
    expect(screen.queryByRole('link', { name: '建立存取權杖' })).toBeNull();
  });
});
