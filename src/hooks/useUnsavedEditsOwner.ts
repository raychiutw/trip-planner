import { useEffect } from 'react';
import { unsavedEdits } from '../lib/unsavedEdits';
import { useUnloadWarning } from './useUnloadWarning';

export function useUnsavedEditsOwner(userId: string | null | undefined): void {
  useUnloadWarning(unsavedEdits.any);
  useEffect(() => { if (userId !== undefined) unsavedEdits.setOwner(userId); }, [userId]);
}
