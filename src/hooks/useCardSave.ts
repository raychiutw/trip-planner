import type { SaveFailure } from '../lib/cardSaveFailure';
import { saveOverLatest, type Send, type Snapshot } from '../lib/saveOverLatest';
import { unsavedEdits, type CardField, type CardValues, type EditDraft, type UnsavedEdit } from '../lib/unsavedEdits';
import { useKnownVersion } from './useKnownVersion';
import { useUnsavedEdit, type UnsavedTarget } from './useUnsavedEdit';

interface CardSave<F extends CardField> extends UnsavedTarget<F> {
  version?: number;
  labels: Record<keyof CardValues[F], string>;
  commit: (fields: CardValues[F]) => void;
}

export type CardSaved = { ok: true; recompute: Promise<boolean> } | { ok: false; failure: SaveFailure; reportUnsaved: () => void };

export function useCardSave<F extends CardField>({ version, labels, commit, ...target }: CardSave<F>, restore: (edit: UnsavedEdit<F>) => void, drop: () => void) {
  const known = useKnownVersion(version, `${target.tripId}:${target.entryId}:${target.poiId ?? ''}`);
  const { beginSave, replaced } = useUnsavedEdit(target, restore, drop);

  const save = async (draft: EditDraft<F> & { base: CardValues[F] }, send: Send<CardValues[F]>, readLatest: () => Promise<Snapshot<CardValues[F]>>): Promise<CardSaved> => {
    const attempt = beginSave(draft);
    const sendIfStillMine: typeof send = async (...args) => (unsavedEdits.hasAnyFromBeforeClear(draft.turns) ? { ok: false, failure: { kind: 'retry' } } : send(...args));
    const outcome = await saveOverLatest({ fields: draft.base, version: known.current }, draft.mine, sendIfStillMine, readLatest);
    const now = outcome.ok ? outcome.saved : outcome.latest;
    if (now && known.learn(now.version)) commit(now.fields);
    if (outcome.ok) {
      attempt.saved();
      return { ok: true, recompute: outcome.recompute };
    }
    const failure: SaveFailure = outcome.clashes.length > 0 ? { kind: 'clash', labels: outcome.clashes.map((f) => labels[f]) } : outcome.failure;
    return { ok: false, failure, reportUnsaved: () => attempt.reportUnsaved(failure) };
  };

  return { save, beginSave, replaced };
}
