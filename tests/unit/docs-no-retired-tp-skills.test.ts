// 守門：活文件不得再引用已刪的 tp skill（ADR-0018、#1864）。CHANGELOG／ADR／歷史 SPEC 除外。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const RETIRED = /\/tp-(check|claude-design|code-verify|create|edit|patch|quality-rules|rebuild|search-strategies|shared|ux-verify)\b/;
const DOCS = ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.claude/memory-sync/MEMORY.md', '.claude/memory-sync/rules-content.md', '.claude/memory-sync/rules-testing.md'];

describe('活文件不引用已刪 tp skill', () => {
  it.each(DOCS)('%s', (f) => {
    const text = readFileSync(resolve(__dirname, '../..', f), 'utf8');
    expect(text.split('\n').filter((l) => RETIRED.test(l))).toEqual([]);
  });
  it('CLAUDE.md／AGENTS.md 不再說有 tp-* data skills', () => {
    for (const f of ['CLAUDE.md', 'AGENTS.md']) {
      expect(readFileSync(resolve(__dirname, '../..', f), 'utf8')).not.toMatch(/`tp-\*`\s*(data )?skills/);
    }
  });
});
