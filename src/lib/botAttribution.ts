import { parseUtcDate } from './parseUtcDate';

export function formatBotAttribution(botName: string | null | undefined, writtenAt: string | null | undefined): string | null {
  const name = botName?.trim();
  const d = parseUtcDate(writtenAt);
  const date = d ? d.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }) : null;
  if (name) return date ? `由 ${name} 產生於 ${date}` : `由 ${name} 產生`;
  return date ? `產生於 ${date}` : null;
}
