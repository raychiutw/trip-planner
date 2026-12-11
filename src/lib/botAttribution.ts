import { parseUtcDate } from './parseUtcDate';

export function formatBotAttribution(botName: string | null | undefined, writtenAt: string | null | undefined): string | null {
  const name = botName?.trim();
  if (!name) return null;
  const d = parseUtcDate(writtenAt);
  if (!d) return `由 ${name} 產生`;
  const date = d.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `由 ${name} 產生於 ${date}`;
}
