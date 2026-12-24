/** #1922：登入、註冊與授權頁只換標題列。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ComponentType } from 'react';
import LoginPage from '../../src/pages/LoginPage';
import SignupPage from '../../src/pages/SignupPage';
import ForgotPasswordPage from '../../src/pages/ForgotPasswordPage';
import ResetPasswordPage from '../../src/pages/ResetPasswordPage';
import EmailVerifyPendingPage from '../../src/pages/EmailVerifyPendingPage';
import VerifyEmailPage from '../../src/pages/VerifyEmailPage';
import InvitePage from '../../src/pages/InvitePage';
import ConsentPage from '../../src/pages/ConsentPage';
import OauthAuthorizePage from '../../src/pages/OauthAuthorizePage';

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('登入、註冊與授權頁的標題列', () => {
  it.each<[string, ComponentType, string, string | null, string | null]>([
    ['/login', LoginPage, '登入', '回 Tripline 首頁', '/'],
    ['/signup', SignupPage, '建立帳號', '返回登入', '/login'],
    ['/signup?invitation=tok', SignupPage, '建立帳號', '返回登入', '/login?invitation=tok'],
    ['/login/forgot', ForgotPasswordPage, '重設密碼', '返回登入', '/login'],
    ['/auth/password/reset?token=tok', ResetPasswordPage, '設定新密碼', '回登入', '/login'],
    ['/auth/password/reset', ResetPasswordPage, '設定新密碼', '回登入', '/login'],
    ['/signup/check-email?email=demo%40example.com', EmailVerifyPendingPage, '查看信箱', '返回登入', '/login'],
    ['/auth/verify-email?token=tok', VerifyEmailPage, '驗證信箱', '回 Tripline 首頁', '/'],
    ['/invite?token=tok', InvitePage, '共編邀請', null, null],
    ['/oauth/consent?client_id=c&redirect_uri=https%3A%2F%2Fexample.com%2Fcb&scope=openid', ConsentPage, '授權請求', null, null],
    ['/oauth/authorize?client_id=c', OauthAuthorizePage, '授權請求', null, null],
  ])('%s', (path, Page, title, label, href) => {
    render(<MemoryRouter initialEntries={[path]}><Page /></MemoryRouter>);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([title]);
    const bar = within(screen.getByTestId('auth-title-bar'));
    const links = bar.queryAllByRole('link');
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual(label ? [label] : []);
    if (href) expect(links[0]).toHaveAttribute('href', href);
    expect(bar.queryByRole('button')).toBeNull();
  });
});
