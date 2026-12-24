/**
 * SaveStatus component 全拔 — v2.33.143 PR18
 *
 * User feedback：「都要拔」(指剩餘 TimelineRail inline + TravelPillDialog footer
 * SaveStatus instance)。拔完後 SaveStatus.tsx 0 caller → 整 component 刪除。
 *
 * 失敗走 showToast；交通方式（#1919）寫在視窗裡，停留點卡片的備註（#1933）：錯誤、重試、放棄修改留在卡片裡，行為在 stop-card-1933.test.tsx。
 */
import { describe, it, expect } from 'vitest';
import { readTimelineRailSources } from './__helpers__/railSources';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const TIMELINE = readTimelineRailSources();
const DIALOG = readFileSync(
  join(__dirname, '../../src/components/trip/TravelPillDialog.tsx'),
  'utf8',
);

describe('PR18 (A): TimelineRail note autosave silent', () => {
  it('SaveStatus import 已拔', () => {
    expect(TIMELINE).not.toMatch(/import SaveStatus from/);
  });

  it('時間軸沒有 SaveStatus', () => {
    expect(TIMELINE).not.toMatch(/<SaveStatus/);
  });
});

describe('PR18 (B): TravelPillDialog 沒有 SaveStatus', () => {
  it('SaveStatus import 已拔；失敗寫在視窗裡（行為在 travel-pill-tap-switch.test.tsx）', () => {
    expect(DIALOG).not.toMatch(/import SaveStatus from/);
    expect(DIALOG).not.toMatch(/<SaveStatus/);
  });
});

describe('PR18 (C): SaveStatus component file 已刪除', () => {
  it('src/components/shared/SaveStatus.tsx 不存在', () => {
    const p = join(__dirname, '../../src/components/shared/SaveStatus.tsx');
    expect(existsSync(p)).toBe(false);
  });
});

describe('PR18 (D): 全 codebase grep — 0 個 SaveStatus import 殘留', () => {
  it('src/ 任何檔案不再 import SaveStatus', () => {
    const fs = require('node:fs');
    function scan(dir: string): string[] {
      const out: string[] = [];
      for (const name of fs.readdirSync(dir)) {
        const full = join(dir, name);
        const s = fs.statSync(full);
        if (s.isDirectory()) out.push(...scan(full));
        else if (name.endsWith('.ts') || name.endsWith('.tsx')) {
          const text = fs.readFileSync(full, 'utf8');
          if (/import\s+SaveStatus\b/.test(text)) out.push(full);
        }
      }
      return out;
    }
    const offenders = scan(join(__dirname, '../../src'));
    expect(offenders).toEqual([]);
  });
});
