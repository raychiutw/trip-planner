// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMoney } from '../../src/lib/expense/money';
import { loadCurrencyCatalog, readCachedCurrencies, __resetCurrencyCatalog } from '../../src/lib/expense/currencyCatalog';

const LIST = [
  { code: 'TWD', name: '新台幣', decimals: 0, countries: ['TW'] },
  { code: 'JPY', name: '日圓', decimals: 0, countries: ['JP'] },
  { code: 'USD', name: '美元', decimals: 2, countries: ['US'] },
];

describe('依幣別最小單位格式化金額', () => {
  it('台幣用 NT$、日圓用 ¥，加千分位；美元兩位小數；負數用減號', () => {
    expect(formatMoney(18000, 'TWD', LIST)).toBe('NT$18,000');
    expect(formatMoney(4800, 'JPY', LIST)).toBe('¥4,800');
    expect(formatMoney(123456, 'USD', LIST)).toBe('US$1,234.56');
    expect(formatMoney(-1250, 'USD', LIST)).toBe('−US$12.50');
  });

  it('清單裡沒有的幣別顯示代碼與原始整數', () => {
    expect(formatMoney(5, 'XXX', LIST)).toBe('XXX 5');
  });
});

describe('幣別清單快取在本機，離線也能用', () => {
  beforeEach(() => { localStorage.clear(); __resetCurrencyCatalog(); });

  it('抓到清單後存在本機；之後抓不到時用本機的', async () => {
    const ok = vi.fn().mockResolvedValue(LIST);
    expect(await loadCurrencyCatalog(ok)).toEqual(LIST);
    __resetCurrencyCatalog();
    expect(readCachedCurrencies()).toEqual(LIST);
    const fail = vi.fn().mockRejectedValue(new Error('offline'));
    expect(await loadCurrencyCatalog(fail)).toEqual(LIST);
  });

  it('沒有本機快取又抓不到時回 null', async () => {
    expect(await loadCurrencyCatalog(vi.fn().mockRejectedValue(new Error('offline')))).toBeNull();
  });
});
