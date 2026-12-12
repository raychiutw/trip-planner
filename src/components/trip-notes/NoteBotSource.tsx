import { formatBotAttribution } from '../../lib/botAttribution';

export interface NoteBotSourceFields {
  botName?: string | null;
  botWrittenAt?: string | null;
}

export const NOTE_BOT_SOURCE_STYLES = `
.tp-note-bot-source { margin-top: 4px; font-size: var(--font-size-caption); line-height: 18px; color: var(--color-muted); }
`;

export default function NoteBotSource({ botName, botWrittenAt }: NoteBotSourceFields) {
  if (!botName?.trim()) return null;
  return <div className="tp-note-bot-source" data-testid="note-bot-source">{formatBotAttribution(botName, botWrittenAt)}</div>;
}
