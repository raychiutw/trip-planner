import { useState, type ReactNode } from 'react';
import { useKeepMine } from '../shared/KeepMineModal';

const SAVE_FAILED = '沒有存到，輸入的內容還在。可能是沒有這趟行程分帳的修改權限，請再試一次。';

export function useSheetSave({ canSave, clashes, save }: { canSave: boolean; clashes: readonly string[]; save: () => Promise<boolean> }): { submit: () => void; busy: boolean; error: string | null; modal: ReactNode } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveNow = async () => {
    if (!canSave || busy) return;
    setBusy(true);
    setError(null);
    if (await save()) return;
    setBusy(false);
    setError(SAVE_FAILED);
  };
  const keepMine = useKeepMine(clashes, () => void saveNow());
  const submit = () => {
    if (!canSave || busy || keepMine.askFirst()) return;
    void saveNow();
  };
  return { submit, busy, error: error ?? keepMine.notice, modal: keepMine.modal };
}
