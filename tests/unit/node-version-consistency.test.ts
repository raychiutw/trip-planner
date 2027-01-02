import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf-8');

describe('Node 版本的宣告彼此一致', () => {
  const major = read('.nvmrc').trim();

  it('.nvmrc（Cloudflare Pages 建置也讀它）是 26', () => {
    expect(major).toBe('26');
  });

  it('package.json 的 engines 與 CONTRIBUTING.md 寫同一個主版本', () => {
    expect(JSON.parse(read('package.json')).engines.node).toBe(`>=${major}.0.0`);
    expect(read('CONTRIBUTING.md')).toContain(`| Node.js | ${major}+ |`);
  });

  it('每個 setup-node 都寫同一個主版本', () => {
    const dir = '.github/workflows';
    for (const file of readdirSync(path.join(ROOT, dir))) {
      const src = read(`${dir}/${file}`);
      const versions = [...src.matchAll(/^\s+node-version: '([^']*)'$/gm)].map((m) => m[1]);
      const setups = src.match(/uses: actions\/setup-node@/g) ?? [];
      expect(versions, file).toEqual(setups.map(() => major));
    }
  });
});
