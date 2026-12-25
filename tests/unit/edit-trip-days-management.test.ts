/**
 * v2.33.0 — EditTripPage 「行程天數」section source-grep regression test。
 *
 * 涵蓋：
 * - days state + DaySummary type
 * - GET /days?all=1 fetch + refetchDays helper
 * - handleAddDay (POST /days with position) + handleConfirmDelete (DELETE /days/:num)
 * - ConfirmModal wire（天數列、補天、平移的畫面行為見 edit-trip-date-flow.test.tsx）
 * - 取代 v2.32.5 read-only date section
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const EDIT_TRIP_SRC = readFileSync(
  path.resolve(__dirname, '../../src/pages/EditTripPage.tsx'),
  'utf8',
);

describe('EditTripPage — v2.33.0 行程天數 section', () => {
  it('DaySummary / PendingDelete interfaces 已定義', () => {
    expect(EDIT_TRIP_SRC).toMatch(/interface DaySummary\b/);
    expect(EDIT_TRIP_SRC).toMatch(/interface PendingDelete\b/);
  });

  it('days state useState<DaySummary[] | null>(null)', () => {
    expect(EDIT_TRIP_SRC).toMatch(/useState<DaySummary\[\]\s*\|\s*null>\(null\)/);
  });

  it('refetchDays callback fetch /trips/:id/days?all=1', () => {
    expect(EDIT_TRIP_SRC).toMatch(/refetchDays.*useCallback/);
    expect(EDIT_TRIP_SRC).toMatch(/typedApiRaw\.get\('\/api\/trips\/\{id\}\/days', \{[^\n]*query: \{ all: '1' \}/);
  });

  it('handleAddDay POST /days with body { position }', () => {
    expect(EDIT_TRIP_SRC).toMatch(/handleAddDay = useCallback\(async \(position: 'start' \| 'end'\)/);
    expect(EDIT_TRIP_SRC).toMatch(
      /typedApiRaw\.post\('\/api\/trips\/\{id\}\/days', \{[^\n]*body: \{ position \}/,
    );
  });

  it('handleConfirmDelete 走 tripMutations.deleteDay（endpoint／錯誤訊息／事件的行為見 trip-mutations.test.tsx）', () => {
    expect(EDIT_TRIP_SRC).toMatch(/handleConfirmDelete = useCallback/);
    expect(EDIT_TRIP_SRC).toMatch(/await deleteDay\(tripId, dayNum\)/);
  });

  it('ConfirmModal import + mount with pendingDelete state', () => {
    expect(EDIT_TRIP_SRC).toMatch(/import ConfirmModal from/);
    expect(EDIT_TRIP_SRC).toMatch(/<ConfirmModal\b[\s\S]{0,400}open=\{!!pendingDelete\}/);
  });

  it('取代既有 read-only date section（不再 render tp-edit-date-readonly）', () => {
    expect(EDIT_TRIP_SRC).not.toMatch(/data-testid="edit-trip-date-readonly"/);
    expect(EDIT_TRIP_SRC).not.toMatch(/修改日期請另建新行程/);
  });

  it('儲存變更 button label 不再寫 dateRange const（避免 unused var）', () => {
    expect(EDIT_TRIP_SRC).not.toMatch(/const dateRange = original\?\.startDate/);
  });
});
