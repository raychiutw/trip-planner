/**
 * #1832 筆記寫入守門：src/ 內對 notes endpoint 的寫入呼叫只准出現在 noteMutations.ts。
 * 行為由 tests/unit/note-mutations.test.ts 走 interface 驗。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../src');
const ALLOWED = new Set(['src/lib/noteMutations.ts']);
const DIRECT = /(?:typedApi(?:Raw)?\.(?:post|patch|put|delete)|apiFetch(?:Raw)?)\(\s*['"`]\/(?:api\/)?trips\/(?:\{id\}|\$\{[^}]+\})\/notes\//;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}

describe('筆記寫入 gate', () => {
  it('src/ 內直接寫入 notes endpoint 只存在於 noteMutations.ts', () => {
    const offenders = walk(ROOT)
      .filter((f) => DIRECT.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(resolve(__dirname, '../..').length + 1))
      .filter((f) => !ALLOWED.has(f));
    expect(offenders).toEqual([]);
  });
});
