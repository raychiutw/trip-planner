import { describe, expect, it } from 'vitest';
import type { ConflictRecord } from '../../src/lib/offline/conflictStore';
import { describeConflict } from '../../src/lib/expenseConflictView';
import { formatMoney } from '../../src/lib/expense/money';

const CURRENCIES = [
  { code: 'JPY', decimals: 0, countries: ['JP'] },
  { code: 'EUR', decimals: 2, countries: ['DE'] },
  { code: 'TWD', decimals: 0, countries: ['TW'] },
  { code: 'KRW', decimals: 0, countries: ['KR'] },
];
const MEMBERS = new Map([['a', '大雄'], ['b', '小美'], ['c', '胖虎']]);
const ctx = { currencies: CURRENCIES, memberName: (id: string) => MEMBERS.get(id) ?? null, userName: (id: string) => (id === 'u-b' ? '小美' : null) };

const BASE = { id: 'e1', title: '居酒屋續攤', category: 'food', amount: 12000, currency: 'JPY', payerId: 'a', splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }, { memberId: 'c' }], version: 3 };

function record(extra: Partial<ConflictRecord>): ConflictRecord {
  return { id: 7, accountId: 'u1', createdAt: '2026-12-20T00:00:00Z', kind: 'stale', type: 'expense.patch', method: 'PATCH', path: '/api/trips/t1/expenses/e1', body: {}, base: BASE, theirs: null, fields: [], ...extra };
}

describe('金額依幣別最小單位格式化', () => {
  it('整數幣別不帶小數、兩位小數幣別帶兩位，千分位分隔', () => {
    expect(formatMoney(12500, 'JPY', CURRENCIES)).toMatch(/12,500$/);
    expect(formatMoney(12500, 'JPY', CURRENCIES)).not.toMatch(/\./);
    expect(formatMoney(1250, 'EUR', CURRENCIES)).toMatch(/12\.50$/);
    expect(formatMoney(123456, 'TWD', CURRENCIES)).toMatch(/123,456$/);
  });
});

describe('衝突卡片內容', () => {
  it('雙方都改到金額與分攤：一起選，顯示雙方的值與對方名字，列出已自動合併的欄位', () => {
    const theirs = { ...BASE, splitMethod: 'exact', splits: [{ memberId: 'a', value: 6600 }, { memberId: 'b', value: 6600 }], amount: 13200, updatedBy: 'u-b', version: 4 };
    const view = describeConflict(record({ body: { amount: 12500, title: '居酒屋', expectedVersion: 3 }, theirs, fields: ['amount', 'currency', 'splitMethod', 'splits'] }), ctx);

    expect(view.kindLabel).toBe('雙方都改到 · 支出');
    expect(view.title).toBe('居酒屋');
    expect(view.theirsLabel).toBe('小美的');
    expect(view.groups.slice(1)).toEqual([{ label: '每人', mine: ['大雄、小美、胖虎'], theirs: ['大雄 JP¥6,600、小美 JP¥6,600'.replaceAll('JP¥', formatMoney(0, 'JPY', CURRENCIES).slice(0, -1))] }]);
    expect(view.groups[0].label).toBe('金額與分攤（一起選）');
    expect(view.groups[0].mine.join(' ')).toMatch(/12,500.*3 人均分/);
    expect(view.groups[0].theirs.join(' ')).toMatch(/13,200.*指定金額/);
    expect(view.autoMerged).toBe('名稱只有你改到，會自動合併。');
    expect(view.choices).toEqual(['mine', 'theirs', 'discard']);
  });

  it.each([
    ['shares', [1, 1], [1, 2], '大雄 1 份、小美 1 份', '大雄 1 份、小美 2 份'],
    ['percent', [5000, 5000], [3350, 6650], '大雄 50%、小美 50%', '大雄 33.5%、小美 66.5%'],
  ])('分攤方式相同（%s）：列出每個人的份數或比例，看得出差別', (splitMethod, mine, theirs, mineText, theirsText) => {
    const split = (values: number[]) => ({ splitMethod, splits: [{ memberId: 'a', value: values[0] }, { memberId: 'b', value: values[1] }] });
    const fields = ['amount', 'currency', 'splitMethod', 'splits'];
    const view = describeConflict(record({ body: { ...split(mine), expectedVersion: 3 }, theirs: { ...BASE, ...split(theirs), version: 4 }, fields }), ctx);
    expect(view.groups[1]).toEqual({ label: '每人', mine: [mineText], theirs: [theirsText] });
  });

  it('分攤相同、只有金額不同：不列每個人', () => {
    const view = describeConflict(record({ body: { amount: 12500, expectedVersion: 3 }, theirs: { ...BASE, amount: 13000, version: 4 }, fields: ['amount'] }), ctx);
    expect(view.groups).toHaveLength(1);
  });

  it('分攤只有順序不同、或一邊沒有分攤資料：不列每個人', () => {
    for (const splits of [[...BASE.splits].reverse(), undefined]) {
      const view = describeConflict(record({ body: { amount: 12500, expectedVersion: 3 }, theirs: { ...BASE, amount: 13000, splits, version: 4 }, fields: ['amount', 'splits'] }), ctx);
      expect(view.groups).toHaveLength(1);
    }
  });

  it('要刪除的支出，旅伴改了金額、分攤和名稱：全部列出', () => {
    const theirs = { ...BASE, title: '宵夜', amount: 9000, splits: BASE.splits.slice(0, 1), version: 4 };
    const [money, split, ...others] = describeConflict(record({ kind: 'deleteStale', method: 'DELETE', theirs }), ctx).groups[0]!.theirs;
    expect(money).toMatch(/12,000 → .*9,000/);
    expect(split).toMatch(/^分攤：/);
    expect(others).toEqual(['名稱：宵夜']);
  });

  it('要刪除的支出，旅伴只改了分攤：說明分攤，不寫成金額沒變', () => {
    const theirs = { ...BASE, splitMethod: 'shares', splits: [{ memberId: 'a', value: 2 }, { memberId: 'b', value: 1 }], version: 4 };
    const view = describeConflict(record({ kind: 'deleteStale', method: 'DELETE', theirs }), ctx);
    expect(view.groups[0]!.theirs).toEqual(['分攤：依份數，大雄 2 份、小美 1 份']);
  });

  it('自己後來又改過同一組：標明清單上的是較早輸入的，雲端那份不說成對方的', () => {
    const fields = ['amount', 'currency', 'splitMethod', 'splits'];
    const view = describeConflict(record({ body: { amount: 12500, title: '居酒屋', expectedVersion: 3 }, theirs: { ...BASE, amount: 9000, updatedBy: 'u-b', version: 4 }, fields, earlier: fields }), ctx);

    expect(view.mineLabel).toBe('你較早改的');
    expect(view.theirsLabel).toBe('雲端目前的');
    expect(view.earlier).toBe('你後來又改過金額與分攤，選「你較早改的」會換回較早的內容。');
    expect(view.autoMerged).toBe('名稱只有你改到，會自動合併。');
  });

  it('被拒絕：說明原因（幣別已不在旅行幣別），可修正或捨棄，修正連到編輯畫面', () => {
    const body = { currency: 'KRW', amount: 38000, payerId: 'a', splitMethod: 'equal', splits: [{ memberId: 'a' }, { memberId: 'b' }, { memberId: 'c' }, { memberId: 'x' }], title: '藥妝店' };
    const view = describeConflict(record({ kind: 'rejected', method: 'PUT', body, base: null, errorCode: 'DATA_VALIDATION', reason: 'CURRENCY_NOT_ALLOWED' }), ctx);

    expect(view.kindLabel).toBe('被拒絕、請修正 · 支出');
    expect(view.danger).toBe(true);
    expect(view.title).toBe('藥妝店');
    expect(view.summary).toMatch(/38,000 · 大雄付 · 4 人均分/);
    expect(view.message).toBe('幣別「KRW」已不在這趟行程的旅行幣別裡，這筆沒有存進去。修正後再送出，或捨棄這筆。');
    expect(view.choices).toEqual(['discard']);
    expect(view.editHref).toBe('/trip/t1/expense?op=edit&sel=e1&conflict=7');
  });

  it('修正被拒的新增時清空名稱：標題是未命名，不拿修正前的名稱', () => {
    const create = { kind: 'rejected' as const, type: 'expense.put', method: 'PUT' as const, errorCode: 'DATA_VALIDATION' as const };
    expect(describeConflict(record({ ...create, body: { ...BASE, title: null } }), ctx).title).toBe(describeConflict(record({ ...create, body: { ...BASE, title: null }, base: null }), ctx).title);
  });

  it('被拒絕的還款：修正連到修正還款的視窗', () => {
    const body = { currency: 'KRW', amount: 700, fromId: 'a', toId: 'b', date: '2027-03-13', note: null };
    const view = describeConflict(record({ kind: 'rejected', method: 'PUT', path: '/api/trips/t1/repayments/r1', body, base: null, errorCode: 'DATA_VALIDATION', reason: 'CURRENCY_NOT_ALLOWED' }), ctx);
    expect(view.editHref).toBe('/trip/t1/expense?repay=r1&conflict=7');
  });

  it('刪除與修改衝突：你的是刪除，對方的是改過的金額', () => {
    const theirs = { ...BASE, title: '計程車', currency: 'EUR', amount: 1840, version: 4 };
    const view = describeConflict(record({ kind: 'deleteStale', method: 'DELETE', path: '/api/trips/t1/expenses/e1?expectedVersion=3', base: { ...theirs, amount: 1250, version: 3 }, theirs }), ctx);

    expect(view.kindLabel).toBe('刪除與修改衝突 · 支出');
    expect(view.title).toBe('計程車');
    expect(view.groups[0].mine).toEqual(['刪除這筆']);
    expect(view.groups[0].theirs.join(' ')).toMatch(/12\.50 → .*18\.40/);
    expect(view.choices).toEqual(['mine', 'theirs']);
  });

  it('分帳成員被別人刪除時，修改被拒絕', () => {
    const view = describeConflict(record({ kind: 'rejected', type: 'expenseMember.patch', path: '/api/trips/t1/expense-members/m1', body: { name: '阿福', expectedVersion: 0 }, base: { id: 'm1', name: '小夫', version: 0 }, errorCode: 'DATA_NOT_FOUND' }), ctx);

    expect(view.kindLabel).toBe('被拒絕、請修正 · 分帳成員');
    expect(view.title).toBe('阿福');
    expect(view.message).toBe('這筆已被別人刪除，這次的修改沒有存進去。');
  });

  it.each([
    ['支出', { type: 'expense.patch', path: '/api/trips/t1/expenses/e1', body: { title: '居酒屋' } }, '居酒屋', '你沒有編輯這趟行程的權限，這筆沒有存進去。'],
    ['刪除支出', { type: 'expense.delete', method: 'DELETE' as const, path: '/api/trips/t1/expenses/e1?expectedVersion=1', body: undefined, base: { title: '晚餐' } }, '晚餐', '你沒有編輯這趟行程的權限，沒有刪除。'],
    ['新增停留點', { type: 'entry.add', method: 'POST' as const, path: '/api/trips/t1/days/1/entries', body: { name: '首里城' }, base: null }, '首里城', '你沒有編輯這趟行程的權限，這筆沒有存進去。'],
    ['行程筆記', { type: 'note.update', path: '/api/trips/t1/notes/flights/3', body: { note: '靠窗' }, base: null }, '航班', '你沒有編輯這趟行程的權限，這筆沒有存進去。'],
  ])('沒有編輯權限的%s：說明原因，只能捨棄', (_what, c, title, message) => {
    const view = describeConflict(record({ kind: 'rejected', theirs: null, fields: [], errorCode: 'PERM_DENIED', ...c }), ctx);
    expect(view).toMatchObject({ tripId: 't1', title, message, problem: '沒有權限', choices: ['discard'], editHref: null });
  });

  describe('行程筆記', () => {
    const base = { airline: '全日空', flight_no: 'NH1863', cabin_class: '', depart_airport: '羽田', depart_at: '2026-07-01T08:20', arrive_airport: '那霸', arrive_at: '', note: '' };
    const note = { type: 'note.update', path: '/api/trips/t1/notes/flights/3', base };

    it('雙方都改到：用筆記的名稱與欄位名稱，兩邊的值都看得到', () => {
      const view = describeConflict(record({
        ...note, body: { depart_at: '2026-07-01T09:00', depart_airport: '成田', note: '靠窗', expectedVersion: 3 },
        theirs: { ...base, depart_at: '', depart_airport: '關西', version: 5 }, fields: ['depart_at', 'depart_airport'],
      }), ctx);
      expect(view).toMatchObject({
        tripId: 't1', entity: 'note', entityId: '3', title: 'NH1863', kindLabel: '雙方都改到 · 航班', theirsLabel: '對方的',
        groups: [{ label: '起飛', mine: ['2026-07-01 09:00'], theirs: ['（空白）'] }, { label: '出發機場', mine: ['成田'], theirs: ['關西'] }],
        autoMerged: '備註只有你改到，會自動合併。', choices: ['mine', 'theirs', 'discard'],
      });
    });

    it('類型與人數用畫面上的說法', () => {
      const kept = { kind: 'restaurant', title: '晚餐', party_size: 0 };
      const view = describeConflict(record({
        type: 'note.update', path: '/api/trips/t1/notes/reservations/4', base: kept,
        body: { kind: 'ticket', party_size: 4 }, theirs: { ...kept, kind: 'transport', party_size: 0, version: 5 }, fields: ['kind', 'party_size'],
      }), ctx);
      expect(view.groups).toEqual([{ label: '類型', mine: ['票券'], theirs: ['交通'] }, { label: '人數', mine: ['4'], theirs: ['（空白）'] }]);
    });

    it('刪除與修改衝突：列出對方改了什麼', () => {
      const view = describeConflict(record({ ...note, type: 'note.delete', kind: 'deleteStale', method: 'DELETE', path: '/api/trips/t1/notes/flights/3?expectedVersion=3', body: undefined, theirs: { ...base, depart_airport: '成田', version: 5 } }), ctx);
      expect(view).toMatchObject({ title: 'NH1863', kindLabel: '刪除與修改衝突 · 航班', groups: [{ mine: ['刪除這筆'], theirs: ['出發機場：成田'] }], choices: ['mine', 'theirs'] });
    });

    it('筆記已刪除：列出沒存進去的內容，只能捨棄', () => {
      const view = describeConflict(record({ ...note, kind: 'rejected', errorCode: 'DATA_NOT_FOUND', body: { note: '靠窗', expectedVersion: 3 } }), ctx);
      expect(view).toMatchObject({ title: 'NH1863', summary: '備註：靠窗', message: '這則筆記已被刪除，這次的修改沒有存進去。', editHref: null, choices: ['discard'] });
    });

    it('新增被拒絕：列出填過的內容', () => {
      const view = describeConflict(record({ type: 'note.create', method: 'POST', path: '/api/trips/t1/notes/reservations', kind: 'rejected', errorCode: 'DATA_VALIDATION', base: null, body: { kind: 'ticket', title: '水族館', party_size: 0, phone: '' } }), ctx);
      expect(view).toMatchObject({ tripId: 't1', entity: 'note', title: '水族館', summary: '類型：票券 · 名稱：水族館', message: '伺服器不接受這次新增，沒有存進去。', editHref: null });
    });
  });

  describe('停留點', () => {
    const stop = { type: 'entry.update', path: '/api/trips/t1/entries/5', base: { title: '金閣寺', start_time: '09:00', end_time: null, description: '原本' } };

    it('雙方都改到：用停留點名稱與欄位名稱，兩邊的值都看得到', () => {
      const view = describeConflict(record({
        ...stop, body: { start_time: '10:00', description: '我的', expectedVersion: 3 },
        theirs: { title: '金閣寺', start_time: '08:00', end_time: null, description: '原本', version: 5 }, fields: ['start_time'],
      }), ctx);
      expect(view).toMatchObject({
        tripId: 't1', entity: 'entry', title: '金閣寺', kindLabel: '雙方都改到 · 停留點',
        groups: [{ label: '開始時間', mine: ['10:00'], theirs: ['08:00'] }], autoMerged: '說明只有你改到，會自動合併。',
        choices: ['mine', 'theirs', 'discard'],
      });
    });

    it('停留點已刪除：列出沒存進去的內容，只能捨棄', () => {
      const view = describeConflict(record({ ...stop, kind: 'rejected', errorCode: 'DATA_NOT_FOUND', body: { end_time: null, description: '我的' }, theirs: null, fields: [] }), ctx);
      expect(view).toMatchObject({ title: '金閣寺', summary: '結束時間：（空白） · 說明：我的', message: '這個停留點已被刪除，這次的修改沒有存進去。', editHref: null, choices: ['discard'] });
    });

    it('其他原因被拒絕：可以回到編輯停留點修正', () => {
      const view = describeConflict(record({ ...stop, kind: 'rejected', errorCode: 'DATA_VALIDATION', body: { start_time: '12:00' }, theirs: null, fields: [] }), ctx);
      expect(view.editHref).toBe(`/trip/t1/stop/5/edit?conflict=${view.id}`);
    });
  });
});
