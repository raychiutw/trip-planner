import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../shared/Icon';
import { routes } from '../../lib/routes';

const STYLES = `
.tp-ask-bot { display: grid; gap: 8px; margin-bottom: 16px; }
.tp-ask-bot-toggle { justify-self: start; }
.tp-ask-bot-card {
  display: grid; gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-secondary);
  font-size: var(--font-size-footnote); line-height: 20px;
}
.tp-ask-bot-hint { color: var(--color-muted); }
.tp-ask-bot-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tp-ask-bot-command {
  flex: 1; min-width: 0;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--color-tertiary);
  color: var(--color-foreground);
  font-family: inherit; font-weight: 600;
  overflow-wrap: anywhere;
}
.tp-ask-bot-link { justify-self: start; }
`;

interface AskBotPanelProps {
  command: string;
  hint: string;
  testId?: string;
}

export default function AskBotPanel({ command, hint, testId }: AskBotPanelProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <div className="tp-ask-bot" data-testid={testId}>
      <style>{STYLES}</style>
      <button
        type="button"
        className="tp-ask-bot-toggle tp-btn tp-btn-inline"
        aria-expanded={open}
        onClick={() => { setOpen((v) => !v); setCopied(null); }}
      >
        <Icon name="sparkle" />
        請你的 Bot 處理
      </button>
      {open && (
        <div className="tp-ask-bot-card">
          <div className="tp-ask-bot-hint">{hint}</div>
          <div className="tp-ask-bot-row">
            <code className="tp-ask-bot-command" data-testid="ask-bot-command">{command}</code>
            <button type="button" className="tp-ask-bot-copy tp-btn tp-btn-inline" onClick={() => void copy()}>
              {copied === 'ok' ? '已複製指令' : copied === 'failed' ? '複製失敗' : '複製指令'}
            </button>
          </div>
          <Link className="tp-ask-bot-link tp-btn tp-btn-inline" to={routes.bot()}>還沒接 Bot？</Link>
        </div>
      )}
    </div>
  );
}
