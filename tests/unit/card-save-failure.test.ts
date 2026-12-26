import { describe, expect, it } from 'vitest';
import { cardSaveFailure, failureOf, leftSaveFailure } from '../../src/lib/cardSaveFailure';

describe('cardSaveFailure', () => {
  it.each([
    [failureOf({ status: 500 }), '備註沒有存到，輸入的內容還在。可以再試一次。'],
    [failureOf({ status: 0 }), '備註沒有存到，輸入的內容還在。目前無法連線，請檢查網路後再試。'],
    [failureOf({ status: 403 }), '備註沒有存到，輸入的內容還在。你沒有編輯這趟行程的權限。'],
    [failureOf({ status: 404 }), '備註沒有存到。此停留點已被刪除。'],
    [failureOf({ status: 400, code: 'X', message: '備註太長' }), '備註沒有存到，輸入的內容還在。備註太長。'],
    [failureOf({ status: 400, code: 'X', message: '備註太長。' }), '備註沒有存到，輸入的內容還在。備註太長。'],
    [failureOf({ status: 400, message: 'Bad Request' }), '備註沒有存到，輸入的內容還在。可以再試一次。'],
    [{ kind: 'poiChanged' as const }, '備註沒有存到，輸入的內容還在。景點已更換。'],
    [failureOf({ status: 409, code: 'STALE_ENTRY', message: 'x' }), '備註沒有存到，輸入的內容還在。協作者更新了此停留點。'],
  ])('還在卡片上：%o', (failure, text) => {
    expect(cardSaveFailure('備註', failure)).toBe(text);
  });
});

describe('leftSaveFailure', () => {
  it.each([
    [failureOf({ status: 500 }), '「首里城」的時間沒有存到，輸入的內容還在。可以再試一次。'],
    [failureOf({ status: 0 }), '「首里城」的時間沒有存到，輸入的內容還在。目前無法連線，請檢查網路後再試。'],
    [{ kind: 'clash' as const, labels: ['開始時間'] }, '「首里城」的時間沒有存到，輸入的內容還在。協作者也修改了開始時間。'],
    [failureOf({ status: 403 }), '「首里城」的時間沒有存到。你沒有編輯這趟行程的權限。'],
    [failureOf({ status: 404 }), '「首里城」的時間沒有存到。此停留點已被刪除。'],
  ])('離開之後：%o', (failure, text) => {
    expect(leftSaveFailure('首里城', '時間', failure)).toBe(text);
  });
});
