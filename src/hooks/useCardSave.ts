import type { SaveFailure } from '../lib/cardSaveFailure';
import type { Fields } from '../lib/offline/fieldMerge';
import { saveOverLatest, type Send, type Snapshot } from '../lib/saveOverLatest';
import type { UnsavedEdit } from '../lib/unsavedEdits';
import { useKnownVersion } from './useKnownVersion';
import { useUnsavedEdit, type UnsavedTarget } from './useUnsavedEdit';

interface CardSave extends UnsavedTarget {
  version?: number;
  labels: Record<string, string>;
  commit: (fields: Fields) => void;
}

export type CardSaved = { ok: true; recompute: Promise<boolean> } | { ok: false; failure: SaveFailure; left: () => void };

export function useCardSave({ version, labels, commit, ...target }: CardSave, restore: (edit: UnsavedEdit) => void) {
  const known = useKnownVersion(version, `${target.tripId}:${target.entryId}:${target.poiId ?? ''}`);
  const { beginSave, replaced } = useUnsavedEdit(target, restore);

  const save = async (seen: Fields, mine: Fields, send: Send, readLatest: () => Promise<Snapshot>): Promise<CardSaved> => {
    const attempt = beginSave({ base: seen, mine });
    const outcome = await saveOverLatest({ fields: seen, version: known.current }, mine, send, readLatest);
    const now = outcome.ok ? outcome.saved : outcome.latest;
    if (now) {
      known.learn(now.version);
      commit(now.fields);
    }
    if (outcome.ok) {
      attempt.saved();
      return { ok: true, recompute: outcome.recompute };
    }
    const failure = { ...outcome.failure, clashes: outcome.clashes.map((f) => labels[f]!) };
    return { ok: false, failure, left: () => attempt.left(failure) };
  };

  return { save, beginSave, replaced };
}
