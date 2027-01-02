/**
 * #1791：聊天頁退場。/bot 與舊網址的轉址在 app-routes.test.tsx。
 */
import { it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';

it('聊天頁不再存在', () => {
  expect(existsSync(path.resolve(__dirname, '../../src/pages/ChatPage.tsx'))).toBe(false);
});
