import type { ReactNode } from 'react';
import clsx from 'clsx';
import Icon from './Icon';

const STYLES = `
.tp-page-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px 24px; text-align: center; }
.tp-page-state-title { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-page-state p { max-width: 20em; margin: 0; color: var(--color-muted); font-size: var(--font-size-callout); line-height: 1.55; overflow-wrap: anywhere; }
.tp-page-state .tp-btn { margin-top: 8px; }
.tp-page-state-icon { display: grid; place-items: center; width: 76px; height: 76px; margin-bottom: 10px; border-radius: 24px; background: var(--color-accent-bg); color: var(--color-accent-text); }
.tp-page-state.is-error .tp-page-state-icon { background: var(--color-destructive-bg); color: var(--color-destructive); }
.tp-page-state-icon .svg-icon { width: 34px; height: 34px; }
`;

export default function PageState({ title, text, icon, heading: Heading = 'h2', tone, role, testId, children }: {
  title: string;
  text?: string;
  icon: string;
  heading?: 'h1' | 'h2';
  tone?: 'error';
  role?: 'alert';
  testId: string;
  children?: ReactNode;
}) {
  return (
    <div className={clsx('tp-page-state', tone === 'error' && 'is-error')} role={role} data-testid={testId}>
      <style>{STYLES}</style>
      <span className="tp-page-state-icon" aria-hidden="true"><Icon name={icon} /></span>
      <Heading className="tp-page-state-title">{title}</Heading>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
