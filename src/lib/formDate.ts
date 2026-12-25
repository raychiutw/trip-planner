export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function formatDateWithWeekday(iso: string, thisYear = new Date().getFullYear()): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y === thisYear ? '' : `${y} 年 `}${m} 月 ${d} 日（${weekday}）`;
}
