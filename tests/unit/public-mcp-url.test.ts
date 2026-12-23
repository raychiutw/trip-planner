// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { publicMcpUrl } from '../../src/lib/accessTokens';
import { BOT_TEXT } from '../../src/lib/connectBot';

afterEach(() => vi.unstubAllEnvs());

describe('publicMcpUrl：由該環境的 VITE_API_BASE_URL 推導（#1825）', () => {
  it('stage 顯示 stage 的 MCP 網址，不含 production', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://trip-planner-api.lean-lean.workers.dev');
    expect(publicMcpUrl()).toBe('https://trip-planner-api.lean-lean.workers.dev/mcp');
    expect(BOT_TEXT.token).toContain('https://trip-planner-api.lean-lean.workers.dev/mcp');
    expect(BOT_TEXT.oauth).not.toContain('api-production');
  });
  it('production 顯示 production 的，去掉尾斜線', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://trip-planner-api-production.lean-lean.workers.dev/');
    expect(publicMcpUrl()).toBe('https://trip-planner-api-production.lean-lean.workers.dev/mcp');
  });
  it('原始碼沒有寫死任何環境的 api 網址', () => {
    const src = readFileSync('src/lib/accessTokens.ts', 'utf8');
    expect(src).not.toMatch(/trip-planner-api[a-z-]*\.lean-lean\.workers\.dev/);
  });
});
