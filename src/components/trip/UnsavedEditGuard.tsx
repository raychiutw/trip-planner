import { useContext } from 'react';
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker, type Location } from 'react-router-dom';
import { useUnloadWarning } from '../../hooks/useUnloadWarning';
import ConfirmModal from '../shared/ConfirmModal';

const placeOf = (l: Location) => `${l.pathname}?${new URLSearchParams(l.search).get('selected') ?? ''}`;

function LeaveGuard({ onDiscard }: { onDiscard: () => void }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => placeOf(currentLocation) !== placeOf(nextLocation));
  return (
    <ConfirmModal
      open={blocker.state === 'blocked'}
      title="捨棄變更？"
      message="剛才的修改還沒有儲存。"
      confirmLabel="捨棄變更"
      onConfirm={() => { onDiscard(); blocker.proceed?.(); }}
      onCancel={() => blocker.reset?.()}
    />
  );
}

export default function UnsavedEditGuard({ onDiscard }: { onDiscard: () => void }) {
  const hasDataRouter = useContext(DataRouterContext) !== null;
  useUnloadWarning(() => true);
  return hasDataRouter ? <LeaveGuard onDiscard={onDiscard} /> : null;
}
