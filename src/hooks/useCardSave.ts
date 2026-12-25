import type { SaveFailure } from '../lib/cardSaveFailure';
import type { Fields } from '../lib/offline/fieldMerge';
import { saveOverLatest, type Send, type Snapshot } from '../lib/saveOverLatest';
import type { EditDraft, UnsavedEdit } from '../lib/unsavedEdits';
import { useKnownVersion } from './useKnownVersion';
import { useUnsavedEdit, type UnsavedTarget } from './useUnsavedEdit';

interface CardSave extends UnsavedTarget {
  version?: number;
  labels: Record<string, string>;
  commit: (fields: Fields) => void;
}

export type CardSaved = { ok: true; recompute: Promise<boolean> } | { ok: false; failure: SaveFailure; reportUnsaved: () => void };

export function useCardSave({ version, labels, commit, ...target }: CardSave, restore: (edit: UnsavedEdit) => void) {
  const known = useKnownVersion(version, `${target.tripId}:${target.entryId}:${target.poiId ?? ''}`);
  const { beginSave, replaced } = useUnsavedEdit(target, restore);

  const save = async (draft: EditDraft, send: Send, readLatest: () => Promise<Snapshot>): Promise<CardSaved> => {
    const attempt = beginSave(draft);
    const outcome = await saveOverLatest({ fields: draft.base, version: known.current }, draft.mine, send, readLatest);
    const now = outcome.ok ? outcome.saved : outcome.latest;
    if (now && known.learn(now.version)) commit(now.fields);
    if (outcome.ok) {
      attempt.saved();
      return { ok: true, recompute: outcome.recompute };
    }
    const failure: SaveFailure = outcome.clashes.length > 0 ? { kind: 'clash', labels: outcome.clashes.map((f) => labels[f]!) } : outcome.failure;
    return { ok: false, failure, reportUnsaved: () => attempt.reportUnsaved(failure) };
  };

  return { save, beginSave, replaced };
}
