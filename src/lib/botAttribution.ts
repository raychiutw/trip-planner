import { parseUtcDate } from './parseUtcDate';

export function formatBotAttribution(botName: string | null | undefined, writtenAt: string | null | undefined): string | null {
  const name = botName?.trim();
  const d = parseUtcDate(writtenAt);
  const date = d ? d.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }) : null;
  if (name) return date ? `由 ${name} 產生於 ${date}` : `由 ${name} 產生`;
  return date ? `產生於 ${date}` : null;
}

export function formatCheckedAt(botName: string | null | undefined, checkedAt: string | null | undefined): string | null {
  const d = parseUtcDate(checkedAt);
  const two = (n: number) => String(n).padStart(2, '0');
  const time = d && `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())} 檢查`;
  return [botName?.trim(), time].filter(Boolean).join(' · ') || null;
}
