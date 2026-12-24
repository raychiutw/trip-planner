/**
 * PR1 — print route + 列印 menu repoint wiring (source grep).
 * Locks: the new /trip/:id/print route exists（選單的「列印」見 menus-1917.test.tsx）.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const main = readFileSync(join(ROOT, 'src/entries/main.tsx'), 'utf8');

describe('trip print route + menu wiring', () => {
  it('registers the print route under /trip/:tripId', () => {
    expect(main).toMatch(/path="print"\s+element=\{<TripPrintPage\s*\/>\}/);
    expect(main).toMatch(/const TripPrintPage = lazyWithRetry\(/);
  });
});
