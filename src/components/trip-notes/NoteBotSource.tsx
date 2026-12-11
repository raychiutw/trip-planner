import { formatBotAttribution } from '../../lib/botAttribution';

const STYLE = {
  marginTop: 4,
  fontSize: 'var(--font-size-caption)',
  lineHeight: '18px',
  color: 'var(--color-muted)',
} as const;

export default function NoteBotSource({ botName, botWrittenAt }: { botName?: string | null; botWrittenAt?: string | null }) {
  const text = formatBotAttribution(botName, botWrittenAt);
  if (!text) return null;
  return <div style={STYLE} data-testid="note-bot-source">{text}</div>;
}
