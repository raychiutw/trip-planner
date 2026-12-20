// 守門：活文件不得再引用已刪的 tp skill（ADR-0018、#1864）。CHANGELOG／ADR／歷史 SPEC 除外。
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const RETIRED = /\/tp-(check|claude-design|code-verify|create|edit|patch|quality-rules|rebuild|search-strategies|shared|ux-verify)\b/;
// 不含 .claude/memory-sync/：那些檔案由 `npm run memory:export` 從本機 memory 產生，會被舊內容蓋回，守門沒有意義。
const DOCS = ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md'];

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

  it('tests/skill-triggers 不再留任何 tp-* 觸發率 fixture（對應 skill 都已退場）', () => {
    const dir = resolve(__dirname, '../skill-triggers');
    const left = existsSync(dir) ? readdirSync(dir).filter((n) => /^tp-.*\.json$/.test(n)) : [];
    expect(left).toEqual([]);
  });

  it.each(['.claude/skills/references/css-hig-rules.md', '.codex/skills/references/css-hig-rules.md'])(
    '%s 不指向不存在的 tp-hig 目錄',
    (f) => {
      expect(readFileSync(resolve(__dirname, '../..', f), 'utf8')).not.toContain('tp-hig/');
    },
  );

  it('GEMINI.md 不再說 skill 定義同步放在 .codex/skills 與 .claude/skills（現況只剩第三方 skill 與共用規範）', () => {
    expect(readFileSync(resolve(__dirname, '../../GEMINI.md'), 'utf8')).not.toContain('skill 定義放在');
  });
});
