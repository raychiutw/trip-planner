import type { ReactNode } from 'react';
import Icon from '../shared/Icon';

export default function ExpenseState({ title, text, icon = 'nav-split', role, testId, children }: {
  title: string;
  text?: string;
  icon?: string;
  role?: 'alert';
  testId: string;
  children?: ReactNode;
}) {
  return (
    <div className="tp-expense-state" role={role} data-testid={testId}>
      <span className="tp-expense-state-icon" aria-hidden="true"><Icon name={icon} /></span>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
