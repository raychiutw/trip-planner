import { useContext } from 'react';
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker, type Location } from 'react-router-dom';
import { useUnloadWarning } from '../../hooks/useUnloadWarning';
import { copyText } from '../../lib/copyText';
import ConfirmModal from '../shared/ConfirmModal';

const placeOf = (l: Location) => `${l.pathname}?${new URLSearchParams(l.search).get('selected') ?? ''}`;

interface GuardProps { onDiscard: () => void; readOnly?: boolean; copyable?: string }

function LeaveGuard({ onDiscard, readOnly = false, copyable }: GuardProps) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => placeOf(currentLocation) !== placeOf(nextLocation));
  const discardAndLeave = () => { onDiscard(); blocker.proceed?.(); };
  return (
    <ConfirmModal
      open={blocker.state === 'blocked'}
      title="捨棄變更？"
      message={readOnly ? '你沒有編輯這趟行程的權限，無法儲存。離開後，剛才的修改不會保留。' : '剛才的修改還沒有儲存。'}
      confirmLabel="捨棄變更"
      alternative={copyable ? { label: '複製並離開', onSelect: () => void copyText(copyable).then((copied) => { if (copied) discardAndLeave(); }) } : undefined}
      onConfirm={discardAndLeave}
      onCancel={() => blocker.reset?.()}
    />
  );
}

export default function UnsavedEditGuard(props: GuardProps) {
  const hasDataRouter = useContext(DataRouterContext) !== null;
  useUnloadWarning(() => true);
  return hasDataRouter ? <LeaveGuard {...props} /> : null;
}
