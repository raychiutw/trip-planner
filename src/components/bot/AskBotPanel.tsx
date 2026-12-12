import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../shared/Icon';
import { routes } from '../../lib/routes';

const STYLES = `
.tp-ask-bot { display: grid; gap: 8px; margin-bottom: 16px; }
.tp-ask-bot-toggle {
  justify-self: start;
  display: inline-flex; align-items: center; gap: 8px;
  min-height: var(--spacing-tap-min);
  padding: 8px 16px;
  border: none; border-radius: var(--radius-full);
  background: var(--color-accent-fill); color: var(--color-accent-foreground);
  font: inherit; font-size: var(--font-size-footnote); font-weight: 700;
  cursor: pointer;
}
.tp-ask-bot-toggle .svg-icon { width: 16px; height: 16px; }
.tp-ask-bot-toggle:focus-visible,
.tp-ask-bot-copy:focus-visible,
.tp-ask-bot-link:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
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
  background: var(--color-background);
  color: var(--color-foreground);
  font-family: inherit; font-weight: 600;
  overflow-wrap: anywhere;
}
.tp-ask-bot-copy {
  min-height: var(--spacing-tap-min);
  padding: 6px 12px;
  border: 1px solid var(--color-border); border-radius: var(--radius-full);
  background: transparent; color: var(--color-foreground);
  font: inherit; font-size: var(--font-size-caption); font-weight: 600;
  cursor: pointer;
}
.tp-ask-bot-copy:hover { border-color: var(--color-accent); color: var(--color-accent-text); }
.tp-ask-bot-link { justify-self: start; color: var(--color-accent-text); font-weight: 600; }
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
        className="tp-ask-bot-toggle"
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
            <button type="button" className="tp-ask-bot-copy" onClick={() => void copy()}>
              {copied === 'ok' ? '已複製指令' : copied === 'failed' ? '複製失敗' : '複製指令'}
            </button>
          </div>
          <Link className="tp-ask-bot-link" to={routes.bot()}>還沒接 Bot？</Link>
        </div>
      )}
    </div>
  );
}
