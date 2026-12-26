import type { ComponentProps } from 'react';
import PageState from '../shared/PageState';

type ExpenseStateProps = Omit<ComponentProps<typeof PageState>, 'icon'> & { icon?: string };

export default function ExpenseState({ icon = 'nav-split', ...props }: ExpenseStateProps) {
  return <PageState icon={icon} {...props} />;
}
