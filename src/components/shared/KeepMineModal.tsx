import ConfirmModal from './ConfirmModal';

export const clashNotice = (what: string) => `協作者也修改了${what}。你的修改已保留；再次儲存前請確認是否覆蓋對方的版本。`;

export default function KeepMineModal({ open, what, onConfirm, onCancel }: { open: boolean; what: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <ConfirmModal
      open={open}
      title="保留你的版本？"
      message={`協作者也修改了${what}。繼續會以你的版本覆蓋對方的版本。`}
      confirmLabel="保留我的版本"
      cancelLabel="繼續編輯"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
