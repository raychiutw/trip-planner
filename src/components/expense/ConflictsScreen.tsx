import { useMemo, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import FormSheet from '../form/FormSheet';
import { FormCheckRow, FormChoiceRow, FormGroup, FormRow } from '../form/FormRows';
import ExpenseState from './ExpenseState';
import { EXPENSE_STATE_STYLES } from './expenseStyles';
import { useCloseSheet } from '../../contexts/SheetRouteContext';
import { describeConflict, parseConflictPath, type ConflictView, type ConflictViewContext } from '../../lib/expenseConflictView';
import type { ConflictChoice, ConflictInbox } from '../../lib/offline/conflictInbox';
import { sameContent } from '../../lib/offline/conflicts';
import type { ConflictRecord } from '../../lib/offline/conflictStore';

const CHANGED = '內容剛有更新，請重新選擇。';

const STYLES = `
.tp-conflicts-intro { margin: 0 16px 16px; color: var(--color-muted); font-size: var(--font-size-callout); line-height: 1.5; }
.tp-conflicts-count { margin: 0; text-align: center; color: var(--color-muted); font-size: var(--font-size-footnote); }
`;

interface Chosen {
  seen: ConflictRecord;
  choice: ConflictChoice;
}

interface GroupProps {
  view: ConflictView;
  chosen: ConflictChoice | undefined;
  onChoose: (choice: ConflictChoice | undefined) => void;
  onFix: () => void;
}

function RejectedGroup({ view, chosen, onChoose, onFix }: GroupProps) {
  return (
    <FormGroup title={`${view.title} · 被拒絕、請修正`} note={view.message} testId="expense-conflict">
      {view.summary && <FormRow label={view.summary} detail={view.entity === 'entry' ? '你離線時改的' : '你離線時記的'} />}
      {view.editHref && <FormRow action label="修正…" onPress={onFix} />}
      <FormCheckRow label="捨棄這筆" checked={chosen === 'discard'} onChange={(on) => onChoose(on ? 'discard' : undefined)} />
    </FormGroup>
  );
}

function ChoiceGroup({ view, chosen, onChoose }: GroupProps) {
  const deleted = view.groups[0]?.mine[0] === '刪除這筆';
  const [first, ...rest] = view.groups;
  const row = (choice: ConflictChoice) => {
    if (choice === 'discard') return { label: '放棄這次修改', detail: '保留雲端版本，你的變更都不送出' };
    const lines = (choice === 'mine' ? first?.mine : first?.theirs) ?? [];
    if (deleted) return choice === 'mine' ? { label: '仍要刪除' } : { label: `保留${view.theirsLabel}`, detail: lines.join('，') };
    const others = rest.map((g) => `${g.label}：${(choice === 'mine' ? g.mine : g.theirs).join('，')}`);
    const who = choice === 'mine' ? '你的' : view.theirsLabel;
    return { label: `${who}：${lines.join('，') || (choice === 'mine' ? '覆蓋雲端版本' : '用雲端的版本')}`, detail: others.join('；') || undefined };
  };
  const what = deleted ? '刪除與修改衝突' : first?.label || '雙方都改到';
  return (
    <FormGroup title={`${view.title} · ${what}`} note={view.autoMerged} testId="expense-conflict">
      {view.choices.filter((c) => c !== 'discard' || view.autoMerged).map((choice) => (
        <FormChoiceRow key={choice} name={`conflict-${view.id}`} {...row(choice)} checked={chosen === choice} onSelect={() => onChoose(choice)} />
      ))}
    </FormGroup>
  );
}

export default function ConflictsScreen({ inbox, tripId, ctx }: { inbox: ConflictInbox; tripId: string; ctx: ConflictViewContext }) {
  const navigate = useNavigate();
  const close = useCloseSheet();
  const snapshot = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot);
  const [choices, setChoices] = useState<Record<number, Chosen | undefined>>({});
  const [error, setError] = useState<string | null>(null);

  const views = useMemo(
    () => snapshot.items.filter((c) => parseConflictPath(c.path).tripId === tripId).map((c) => describeConflict(c, ctx)),
    [snapshot.items, tripId, ctx],
  );
  const recordOf = (id: number) => snapshot.items.find((c) => c.id === id)!;
  const pickOf = (id: number) => {
    const pick = choices[id];
    return pick && sameContent(pick.seen, recordOf(id)) ? pick : undefined;
  };
  const picked = views.flatMap((v) => pickOf(v.id) ?? []);
  const outdated = views.some((v) => choices[v.id] && !pickOf(v.id));
  const choose = (id: number, choice: ConflictChoice | undefined) => {
    setError(null);
    setChoices((prev) => ({ ...prev, [id]: choice && { seen: recordOf(id), choice } }));
  };

  const apply = async (): Promise<boolean | 'stay'> => {
    setError(null);
    try {
      let changed = false;
      for (const { seen, choice } of picked) changed = await inbox.resolve(seen, choice) === 'changed' || changed;
      if (!changed) return true;
      setError(CHANGED);
      return 'stay';
    } catch {
      setError('有變更沒處理成功，請再試一次。');
      return false;
    }
  };
  const fix = async (href: string) => { if (await apply() === true) navigate(href, { replace: true }); };

  return (
    <FormSheet
      routed
      title="同步衝突"
      testId="expense-conflicts"
      onClose={close}
      autosave={{ pending: picked.length > 0, flush: apply, testId: 'expense-conflicts-done' }}
      error={error ?? (outdated ? CHANGED : null)}
      errorTestId="expense-conflicts-error"
    >
      <style>{STYLES}</style>
      <style>{EXPENSE_STATE_STYLES}</style>
      {views.length === 0 ? (
        <ExpenseState icon="check" title="沒有待處理的衝突" text="所有變更都已同步。" testId="expense-conflicts-empty" />
      ) : (
        <>
          <p className="tp-conflicts-intro">這些變更和雲端版本不同，請逐筆選要保留哪一邊。還沒選的會留到下次。</p>
          {views.map((view) => {
            const Group = view.danger ? RejectedGroup : ChoiceGroup;
            return <Group key={view.id} view={view} chosen={pickOf(view.id)?.choice} onChoose={(c) => choose(view.id, c)} onFix={() => void fix(view.editHref!)} />;
          })}
          <p className="tp-conflicts-count" role="status">已選 {picked.length} / {views.length} 筆</p>
        </>
      )}
    </FormSheet>
  );
}
