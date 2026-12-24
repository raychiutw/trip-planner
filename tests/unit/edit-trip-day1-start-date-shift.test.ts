/**
 * v2.33.8 — EditTripPage 整體平移行程 (Day 1 起始日期 shift) source-grep tests.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = readFileSync(
  path.resolve(__dirname, '../../src/pages/EditTripPage.tsx'),
  'utf8',
);

describe('EditTripPage — v2.33.8 Day 1 起始日期平移', () => {
  it('handleConfirmShift callback 呼叫 POST /days/shift', () => {
    expect(SRC).toMatch(/handleConfirmShift = useCallback/);
    expect(SRC).toMatch(
      /typedApiRaw\.post\('\/api\/trips\/\{id\}\/days\/shift', \{[^\n]*body: \{ startDate: shiftNewDate \}/,
    );
  });
});
