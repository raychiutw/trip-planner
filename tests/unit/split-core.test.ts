import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import * as core from '../../src/lib/splitCore';

const doc = JSON.parse(readFileSync(join(__dirname, '../fixtures/split-core-cases.json'), 'utf8'));
const currencies: core.Currency[] = doc.currencies;
const currencyOf = (code: string) => currencies.find((c) => c.code === code)!;

type Case = Record<string, any> & { name: string; expected: unknown };
const group = (key: string): Case[] => doc[key];

describe('分帳核心（api 複本）：共用測試資料', () => {
  it.each(group('toMinorUnits'))('toMinorUnits：$name', (c) => expect(core.toMinorUnits(c.input, currencyOf(c.currency))).toBe(c.expected));
  it.each(group('formatMinorUnits'))('formatMinorUnits：$name', (c) => expect(core.formatMinorUnits(c.amount, currencyOf(c.currency))).toBe(c.expected));
  it.each(group('apportion'))('apportion：$name', (c) => expect(core.apportion(c.expense)).toEqual(c.expected));
  it.each(group('validateExpense'))('validateExpense：$name', (c) => expect(core.validateExpense(c.expense, c.context)).toBe(c.expected));
  it.each(group('validateRepayment'))('validateRepayment：$name', (c) => expect(core.validateRepayment(c.repayment, c.context)).toBe(c.expected));
  it.each(group('suggestTravelCurrencies'))('suggestTravelCurrencies：$name', (c) => expect(core.suggestTravelCurrencies(c.countries, currencies, c.homeCurrency)).toEqual(c.expected));
  it.each(group('settle'))('settle：$name', (c) => expect(core.settle({ ...c.input, currencies })).toEqual(c.expected));
});
