import { describe, expect, it } from 'vitest';
import { dirtyFields, rebaseMerge } from '../../src/lib/offline/fieldMerge';

const MONEY = ['amount', 'currency', 'splitMethod', 'splits'];

describe('三方比對', () => {
  it('只有我改、或只有對方改的欄位不算衝突', () => {
    const base = { title: '晚餐', note: null, amount: 1000 };
    const ours = { title: '居酒屋' };
    const theirs = { title: '晚餐', note: '加點', amount: 1000 };
    expect(rebaseMerge(base, ours, theirs)).toEqual([]);
  });

  it('同一欄位雙方改成不同值才算衝突，改成一樣不算', () => {
    const base = { title: '晚餐', category: 'food' };
    expect(rebaseMerge(base, { title: '居酒屋' }, { title: '燒肉', category: 'food' })).toEqual(['title']);
    expect(rebaseMerge(base, { title: '居酒屋' }, { title: '居酒屋', category: 'food' })).toEqual([]);
  });

  it('宣告為一組的欄位，雙方各改組內不同欄位也算衝突，整組列出', () => {
    const base = { amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }], title: 'x' };
    const ours = { amount: 1200 };
    const theirs = { ...base, splits: [{ memberId: 'a' }] };
    expect(rebaseMerge(base, ours, theirs, [MONEY])).toEqual(MONEY);
  });

  it('組內只有一方改過不算衝突；陣列與物件依內容比較', () => {
    const base = { amount: 1000, currency: 'JPY', splitMethod: 'equal', splits: [{ memberId: 'a' }] };
    const theirs = { ...base, splits: [{ memberId: 'a' }] };
    expect(rebaseMerge(base, { amount: 1200 }, theirs, [MONEY])).toEqual([]);
  });

  it('使用者實際改過的欄位只算與入佇列當下不同的', () => {
    expect(dirtyFields({ title: 'a', splits: [{ memberId: 'x' }] }, { title: 'a', splits: [{ memberId: 'y' }] })).toEqual(['splits']);
  });
});
