/** 五類筆記的清單文字與表單值（#1919）；App 照同一份規則做。 */
import { describe, expect, it } from 'vitest';
import { NOTE_SECTIONS, changedFields, combineDateTime, draftOf, filledLines, missingRequired, rowName, splitDateTime, type NoteRow } from '../../src/lib/noteForms';

const spec = (key: string) => NOTE_SECTIONS.find((s) => s.key === key)!;
const row = (fields: Record<string, unknown>) => ({ id: 1, version: 0, ...fields }) as NoteRow;

describe('清單的標題與小字', () => {
  it.each([
    ['flights', { airline: '全日空', flightNo: 'NH1863', departAt: '2026-07-01T08:20', cabinClass: '經濟艙' }, 'NH1863', '7/1 08:20 出發 · 經濟艙'],
    ['flights', { airline: '全日空', flightNo: '', departAt: '', cabinClass: '' }, '全日空', ''],
    ['lodgings', { name: '海之家飯店', checkInAt: '2026-07-01T15:00', checkOutAt: '2026-07-03T11:00' }, '海之家飯店', '7/1 – 7/3 · 2 晚'],
    ['lodgings', { name: '民宿', checkInAt: '2026-07-01', checkOutAt: null }, '民宿', '7/1 入住'],
    ['reservations', { kind: 'transport', title: '租車取車', reservedAt: '2026-07-01T10:30', partySize: 4, note: '那霸機場店' }, '租車取車', '7/1 10:30 · 4 人 · 那霸機場店'],
    ['reservations', { kind: 'ticket', title: '水族館', reservedAt: '', partySize: 0, note: '' }, '水族館', '票券'],
    ['pretrip', { title: '', content: '正本和影本各一份' }, '未命名行前須知', '正本和影本各一份'],
    ['emergency', { kind: 'police', name: '沖繩縣警察', phone: '110', relationship: '' }, '沖繩縣警察', '警察 · 110'],
  ])('%s %o', (key, fields, title, detail) => {
    expect(rowName(spec(key), row(fields))).toBe(title);
    expect(spec(key).rowDetail(row(fields))).toBe(detail);
  });

  it('檢視成員看得到每個有填的欄位，不含空白與人數 0', () => {
    expect(filledLines(spec('reservations'), row({ kind: 'restaurant', title: '居酒屋', reservedAt: '2026-07-02T19:00', partySize: 0, reservationNo: 'R-1', phone: '', note: '靠窗' })))
      .toEqual(['類型：餐廳', '預訂：7/2 19:00', '預約編號：R-1', '備註：靠窗']);
  });
});

describe('表單值', () => {
  it('沒填的是空字串；舊資料的 null 不會變成 "null"', () => {
    expect(draftOf(spec('lodgings'), row({ name: '飯店', address: null }))).toMatchObject({ name: '飯店', address: '', phone: '' });
  });

  it('新增時帶預設類型，必填沒填或只有空白不能送出', () => {
    const draft = draftOf(spec('reservations'), null);
    expect(draft).toMatchObject({ kind: 'restaurant', partySize: 0, title: '' });
    expect(missingRequired(spec('reservations'), draft)).toBe(true);
    expect(missingRequired(spec('reservations'), { ...draft, title: '  ' })).toBe(true);
    expect(missingRequired(spec('reservations'), { ...draft, title: '午餐' })).toBe(false);
  });

  it('航班的航空公司與航班編號填一個就能存', () => {
    const flights = spec('flights');
    const draft = draftOf(flights);
    expect(missingRequired(flights, draft)).toBe(true);
    expect(missingRequired(flights, { ...draft, flightNo: ' ' })).toBe(true);
    expect(missingRequired(flights, { ...draft, flightNo: 'NH1863' })).toBe(false);
    expect(missingRequired(flights, { ...draft, airline: '全日空' })).toBe(false);
  });

  it('只送改過的欄位，清空也算改過', () => {
    expect(changedFields({ a: '1', b: '2', c: '' }, { a: '1', b: '', c: '3' })).toEqual({ b: '', c: '3' });
  });

  it('行前須知的表單沒有「分類」', () => {
    expect(Object.keys(draftOf(spec('pretrip'), row({ section: '貨幣', title: 't', content: 'c' })))).toEqual(['title', 'content']);
  });
});

describe('日期時間', () => {
  it.each([
    ['2026-07-29T10:45', { date: '2026-07-29', time: '10:45' }],
    ['2026-07-29T10:45:30', { date: '2026-07-29', time: '10:45' }],
    ['2026-07-29', { date: '2026-07-29', time: '' }],
    ['10:45', { date: '', time: '10:45' }],
    ['', { date: '', time: '' }],
  ])('%s', (value, parts) => {
    expect(splitDateTime(value)).toEqual(parts);
  });

  it('兩個都有才用 T 接起來', () => {
    expect(combineDateTime('2026-07-29', '10:45')).toBe('2026-07-29T10:45');
    expect(combineDateTime('2026-07-29', '')).toBe('2026-07-29');
    expect(combineDateTime('', '10:45')).toBe('10:45');
    expect(combineDateTime('', '')).toBe('');
  });
});
