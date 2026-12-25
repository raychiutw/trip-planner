import { describe, expect, it } from 'vitest';
import { canRetrySave, cardSaveFailure } from '../../src/lib/cardSaveFailure';

describe('cardSaveFailure', () => {
  it.each([
    [{ status: 500 }, true, '備註沒有存到，輸入的內容還在。可以再試一次。'],
    [{ status: 500 }, false, '備註沒有存到。可以再試一次。'],
    [{ status: 0 }, true, '備註沒有存到，輸入的內容還在。目前無法連線，請檢查網路後再試。'],
    [{ status: 403 }, true, '備註沒有存到，輸入的內容還在。你沒有編輯這趟行程的權限。'],
    [{ status: 404 }, true, '備註沒有存到。此停留點已被刪除。'],
    [{ status: 400, code: 'X', message: '備註太長' }, true, '備註沒有存到，輸入的內容還在。備註太長。'],
    [{ status: 400, code: 'X', message: '備註太長。' }, true, '備註沒有存到，輸入的內容還在。備註太長。'],
    [{ status: 400, message: 'Bad Request' }, true, '備註沒有存到，輸入的內容還在。可以再試一次。'],
    [{ status: 400, message: 'Bad Request' }, false, '備註沒有存到。伺服器不接受這個內容。'],
  ])('%o，輸入還在＝%s', (failure, kept, text) => {
    expect(cardSaveFailure('備註', failure, kept)).toBe(text);
  });

  it.each([[0, true], [400, false], [500, true], [403, false], [404, false]])('%i 可以重試＝%s', (status, retry) => {
    expect(canRetrySave({ status })).toBe(retry);
  });
});
