import { describe, expect, it } from 'vitest';
import { newClientId } from '../../src/lib/expense/clientId';

const API_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('用戶端 UUID', () => {
  it('有 crypto.randomUUID 時用它，並轉成小寫', () => {
    expect(newClientId({ randomUUID: () => 'ABCDEF01-2345-4678-9ABC-DEF012345678' })).toBe('abcdef01-2345-4678-9abc-def012345678');
  });

  it('不支援 randomUUID 時改用 getRandomValues 組出 v4 UUID', () => {
    const fill = (array: Uint8Array<ArrayBuffer>) => array.fill(0xff);
    expect(newClientId({ getRandomValues: fill })).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('連 crypto 都沒有時仍產生符合 api 格式、不重複的 v4 UUID', () => {
    const ids = new Set(Array.from({ length: 200 }, () => newClientId(null)));
    expect(ids.size).toBe(200);
    for (const id of ids) {
      expect(id).toMatch(API_ID);
      expect(id).toMatch(V4);
    }
  });
});
