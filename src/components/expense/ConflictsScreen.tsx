import { useMemo, useState, useSyncExternalStore } from 'react';
import Icon from '../shared/Icon';
import { Link, useNavigate } from 'react-router-dom';
import TitleBar from '../shell/TitleBar';
import { describeConflict, parseConflictPath, type ConflictView, type ConflictViewContext } from '../../lib/expenseConflictView';
import type { ConflictChoice, ConflictInbox } from '../../lib/offline/conflictInbox';
import { showToast } from '../../lib/toastBus';
import { tripDestination } from '../shell/navItems';

const STYLES = `
.tp-conflicts { min-height: 100%; background: var(--color-secondary); }
.tp-conflicts-body { max-width: 760px; margin: 0 auto; padding: 16px 16px calc(24px + var(--nav-overlay-h)); display: flex; flex-direction: column; gap: 12px; }
.tp-conflicts-intro { margin: 0; color: var(--color-muted); font-size: var(--font-size-footnote); line-height: 1.5; }
.tp-conflict-card { background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 16px; }
.tp-conflict-kind { font-size: var(--font-size-caption); color: var(--color-muted); }
.tp-conflict-kind[data-danger="true"] { color: var(--color-destructive); }
.tp-conflict-card h3 { margin: 2px 0 10px; font-size: var(--font-size-headline); }
.tp-conflict-sub { color: var(--color-muted); font-size: var(--font-size-footnote); }
.tp-conflict-group-label { margin: 0 0 6px; }
.tp-conflict-choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; border: 0; padding: 0; margin: 0; }
.tp-conflict-choice { display: flex; gap: 8px; align-items: flex-start; padding: 10px; border-radius: var(--radius-md); background: var(--color-secondary); cursor: pointer; min-height: var(--spacing-tap-min); }
.tp-conflict-choice:has(input:checked) { outline: 2px solid var(--color-accent); }
.tp-conflict-choice input { margin-top: 3px; }
.tp-conflict-values { display: flex; flex-direction: column; }
.tp-conflict-merged { margin-top: 8px; }
.tp-conflict-message { margin: 8px 0 0; line-height: 1.5; }
.tp-conflict-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
.tp-conflicts-empty { text-align: center; color: var(--color-muted); padding: 36px 16px; }
`;

const CHOICE_LABEL: Record<ConflictChoice, string> = { mine: '你的', theirs: '', discard: '放棄這次修改' };

function ChoiceOptions({ view, chosen, onChoose }: { view: ConflictView; chosen: ConflictChoice | undefined; onChoose: (c: ConflictChoice) => void }) {
  const group = view.groups[0];
  const lines = (choice: ConflictChoice): string[] => {
    if (choice === 'discard') return ['保留雲端版本，你的變更都不送出'];
    if (!group) return [choice === 'mine' ? '用你的版本覆蓋' : '用雲端的版本'];
    return choice === 'mine' ? group.mine : group.theirs;
  };
  return (
    <div role="radiogroup" aria-label={`${view.title}：選一個版本`} className="tp-conflict-choices">
      {view.choices.map((choice) => (
        <label key={choice} className="tp-conflict-choice">
          <input type="radio" name={`conflict-${view.id}`} checked={chosen === choice} onChange={() => onChoose(choice)} />
          <span className="tp-conflict-values">
            <span className="tp-conflict-sub">{choice === 'theirs' ? view.theirsLabel : CHOICE_LABEL[choice]}</span>
            {lines(choice).map((line, i) => <span key={i}>{line}</span>)}
          </span>
        </label>
      ))}
    </div>
  );
}

function ConflictCard({ view, chosen, onChoose }: { view: ConflictView; chosen: ConflictChoice | undefined; onChoose: (c: ConflictChoice) => void }) {
  const headingId = `conflict-${view.id}-title`;
  return (
    <article className="tp-conflict-card" aria-labelledby={headingId} data-testid="expense-conflict">
      <div className="tp-conflict-kind" data-danger={view.danger ? 'true' : undefined}>{view.kindLabel}</div>
      <h3 id={headingId}>{view.title}</h3>
      {view.danger ? (
        <>
          {view.summary && <div><div className="tp-conflict-sub">你離線時記的</div><div>{view.summary}</div></div>}
          <p className="tp-conflict-message">{view.message}</p>
          <div className="tp-conflict-actions">
            <button type="button" className="tp-btn" aria-pressed={chosen === 'discard'} onClick={() => onChoose('discard')}>捨棄</button>
            {view.editHref && <Link className="tp-btn" to={view.editHref}>修正…</Link>}
          </div>
        </>
      ) : (
        <>
          {view.groups[0]?.label && <div className="tp-conflict-sub tp-conflict-group-label">{view.groups[0].label}</div>}
          {view.groups.length === 0 && <p className="tp-conflict-sub tp-conflict-group-label">這筆在你離線時被別人改過。</p>}
          <ChoiceOptions view={view} chosen={chosen} onChoose={onChoose} />
          {view.groups.slice(1).map((g) => (
            <div key={g.label} className="tp-conflict-sub tp-conflict-merged">{g.label}：你的「{g.mine.join(' ')}」，{view.theirsLabel}「{g.theirs.join(' ')}」，一起依上面的選擇。</div>
          ))}
          {view.autoMerged && <div className="tp-conflict-sub tp-conflict-merged">{view.autoMerged}</div>}
        </>
      )}
    </article>
  );
}

export default function ConflictsScreen({ inbox, tripId, ctx }: { inbox: ConflictInbox; tripId: string; ctx: ConflictViewContext }) {
  const navigate = useNavigate();
  const snapshot = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot);
  const [choices, setChoices] = useState<Record<number, ConflictChoice>>({});
  const [busy, setBusy] = useState(false);
  const back = () => navigate(tripDestination('/expense', tripId));

  const views = useMemo(
    () => snapshot.items.filter((c) => parseConflictPath(c.path).tripId === tripId).map((c) => describeConflict(c, ctx)),
    [snapshot.items, tripId, ctx],
  );

  const done = async () => {
    const picked = views.filter((v) => choices[v.id]);
    if (picked.length === 0) { back(); return; }
    setBusy(true);
    try {
      for (const v of picked) await inbox.resolve(v.id, choices[v.id]!);
    } catch {
      showToast('有變更沒處理成功，請再試一次', 'error');
      setBusy(false);
      return;
    }
    setBusy(false);
    setChoices({});
    if (picked.length === views.length) back();
  };

  return (
    <div className="tp-conflicts" data-testid="expense-conflicts-page">
      <style>{STYLES}</style>
      <TitleBar
        title="同步衝突"
        back={back}
        backLabel="分帳"
        backLabelVisible
        actions={<button type="button" className="tp-titlebar-action tp-titlebar-action--labeled tp-titlebar-action--done is-primary" aria-label="完成" onClick={() => { void done(); }} disabled={busy}><Icon name="check" /><span className="tp-titlebar-action-label">完成</span></button>}
      />
      <main className="tp-conflicts-body">
        {views.length === 0 ? (
          <p className="tp-conflicts-empty">沒有需要處理的同步衝突。</p>
        ) : (
          <>
            <p className="tp-conflicts-intro">這些離線時的變更跟雲端版本不一致。每筆選一個版本，選好後按「完成」。</p>
            {views.map((view) => (
              <ConflictCard key={view.id} view={view} chosen={choices[view.id]} onChoose={(c) => setChoices((prev) => ({ ...prev, [view.id]: c }))} />
            ))}
          </>
        )}
      </main>
    </div>
  );
}
