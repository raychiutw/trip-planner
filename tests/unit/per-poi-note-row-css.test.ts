// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = readFileSync(join(__dirname, '../../src/components/trip/PerPoiNoteRow.tsx'), 'utf8');

describe('per-POI 備註 CSS 合規（v2.34.0 adversarial H2/M3）', () => {
  it('read row cursor: pointer（role="button" 互動元素，非 text I-beam）', () => {
    const rule = SRC.match(/\.tp-poi-note-read \{[\s\S]*?\}/);
    expect(rule).toBeTruthy();
    expect(rule![0]).toMatch(/cursor: pointer/);
  });

  it('note-bar flex-wrap: wrap（≤640px 窄欄「完成」+ kbd 提示不 horizontal overflow）', () => {
    const rule = SRC.match(/\.tp-poi-note-bar \{[\s\S]*?\}/);
    expect(rule).toBeTruthy();
    expect(rule![0]).toMatch(/flex-wrap: wrap/);
  });
});
