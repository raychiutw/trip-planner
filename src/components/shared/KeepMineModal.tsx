import { useCallback, useState, type ReactNode } from 'react';
import { clashReason } from '../../lib/cardSaveFailure';
import ConfirmModal from './ConfirmModal';

export const clashNotice = (clashes: readonly string[]) => (clashes.length > 0 ? `${clashReason(clashes)}你的修改已保留；再次儲存前請確認是否覆蓋對方的版本。` : null);

export default function KeepMineModal({ open, clashes, onConfirm, onCancel }: { open: boolean; clashes: readonly string[]; onConfirm: () => void; onCancel: () => void }) {
  return (
    <ConfirmModal
      open={open}
      title="保留你的版本？"
      message={`${clashReason(clashes)}繼續會以你的版本覆蓋對方的版本。`}
      confirmLabel="保留我的版本"
      cancelLabel="繼續編輯"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

export function useKeepMine(clashes: readonly string[], keepMine: () => void): { notice: string | null; askFirst: () => boolean; modal: ReactNode } {
  const [asking, setAsking] = useState(false);
  const clashing = clashes.length > 0;
  const askFirst = useCallback(() => {
    setAsking(clashing);
    return clashing;
  }, [clashing]);
  return {
    notice: clashNotice(clashes),
    askFirst,
    modal: <KeepMineModal open={asking} clashes={clashes} onConfirm={() => { setAsking(false); keepMine(); }} onCancel={() => setAsking(false)} />,
  };
}
