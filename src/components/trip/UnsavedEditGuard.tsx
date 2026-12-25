/** 卡片裡的修改存不了時，離開頁面前先問要不要捨棄。 */
import { useContext } from 'react';
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker, type Location } from 'react-router-dom';
import { useUnloadWarning } from '../../hooks/useUnloadWarning';
import ConfirmModal from '../shared/ConfirmModal';

const placeOf = (l: Location) => `${l.pathname}?${new URLSearchParams(l.search).get('selected') ?? ''}`;

function LeaveGuard() {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => placeOf(currentLocation) !== placeOf(nextLocation));
  return (
    <ConfirmModal
      open={blocker.state === 'blocked'}
      title="捨棄變更？"
      message="剛才的修改還沒有儲存。"
      confirmLabel="捨棄變更"
      onConfirm={() => blocker.proceed?.()}
      onCancel={() => blocker.reset?.()}
    />
  );
}

export default function UnsavedEditGuard() {
  const hasDataRouter = useContext(DataRouterContext) !== null;
  useUnloadWarning(() => true);
  return hasDataRouter ? <LeaveGuard /> : null;
}
