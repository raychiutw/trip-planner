import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../shared/Icon';
import { routes } from '../../lib/routes';

const STYLES = `
.tp-ask-bot { margin: 0 0 22px; padding: 16px; border-radius: var(--radius-grouped); background: var(--color-secondary); }
.tp-ask-bot-head { display: flex; align-items: center; gap: 12px; }
.tp-ask-bot-icon { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--tone); color: var(--tone-fg); }
.tp-ask-bot-icon .svg-icon { width: 22px; height: 22px; }
.tp-ask-bot-title { margin: 0; font-size: var(--font-size-body); font-weight: 600; line-height: 1.35; }
.tp-ask-bot-hint { font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-muted); }
.tp-ask-bot-command {
  display: block; margin: 12px 0; padding: 10px 14px; border-radius: 14px;
  background: var(--tone-bg); color: var(--tone-text);
  font-family: inherit; font-size: var(--font-size-body); line-height: 1.45; overflow-wrap: anywhere;
}
.tp-ask-bot-actions { display: flex; flex-wrap: wrap; gap: 8px; }
`;

interface AskBotPanelProps {
  command: string;
  testId?: string;
}

export default function AskBotPanel({ command, testId }: AskBotPanelProps) {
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
    <section className="tp-ask-bot" data-tone="caramel" aria-label="請你的 Bot 處理" data-testid={testId}>
      <style>{STYLES}</style>
      <div className="tp-ask-bot-head">
        <span className="tp-ask-bot-icon" aria-hidden="true"><Icon name="nav-bot" /></span>
        <div>
          <h2 className="tp-ask-bot-title">請你的 Bot 處理</h2>
          <div className="tp-ask-bot-hint">把這句話貼給你的 Bot</div>
        </div>
      </div>
      <code className="tp-ask-bot-command" data-testid="ask-bot-command">{command}</code>
      <div className="tp-ask-bot-actions">
        <button type="button" className="tp-ask-bot-copy tp-btn tp-btn-inline" onClick={() => void copy()}>
          <Icon name="copy" />
          <span aria-live="polite">{copied === 'ok' ? '已複製指令' : copied === 'failed' ? '複製失敗' : '複製指令'}</span>
        </button>
        <Link className="tp-btn tp-btn-inline" to={routes.bot()}>還沒接 Bot？</Link>
      </div>
    </section>
  );
}
