export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** `2026-07-01` → 「7 月 1 日（三）」；不是今年的加上年份。 */
export function formatDateWithWeekday(iso: string, thisYear = new Date().getFullYear()): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y === thisYear ? '' : `${y} 年 `}${m} 月 ${d} 日（${weekday}）`;
}
