import Icon from '../shared/Icon';
import { Avatar } from './ExpenseDetail';
import { visibleMembers } from '../../lib/expense/expenseDraft';
import type { ExpenseLedger, ExpenseMember } from '../../lib/expense/types';

export interface MemberDraft {
  name: string;
  userId: string;
  defaultIncluded: boolean;
  defaultShares: string;
}

export function memberDraftOf(member: ExpenseMember | null): MemberDraft {
  return member
    ? { name: member.name, userId: member.userId ?? '', defaultIncluded: member.defaultIncluded, defaultShares: String(member.defaultShares) }
    : { name: '', userId: '', defaultIncluded: true, defaultShares: '1' };
}

export function memberDraftValid(draft: MemberDraft): boolean {
  const name = draft.name.trim();
  return name.length >= 1 && [...name].length <= 50 && /^[1-9]\d{0,5}$/.test(draft.defaultShares.trim());
}

export function linkableAccounts(ledger: ExpenseLedger, member: ExpenseMember | null): { userId: string; name: string }[] {
  const out = ledger.members
    .filter((m) => m.userId && m.id !== member?.id && m.version === 0 && !ledger.members.some((o) => o.version > 0 && o.userId === m.userId))
    .map((m) => ({ userId: m.userId!, name: m.name }));
  if (member?.userId) out.unshift({ userId: member.userId, name: member.name });
  return out;
}

export function MemberList({ ledger, onOpen }: { ledger: ExpenseLedger; onOpen: (id: string) => void }) {
  return (
    <div className="tp-xp-op" data-testid="expense-members">
      <div className="tp-xp-group">
        {visibleMembers(ledger).map((m) => (
          <div className="tp-xp-swipe" key={m.id}>
            <button type="button" className="tp-xp-row" onClick={() => onOpen(m.id)} data-testid="expense-member-row">
              <Avatar name={m.name} linked={!!m.userId} />
              <span className="tp-xp-row-main">
                <span style={{ display: 'block' }}>{m.name}{m.id === ledger.myMemberId ? '（你）' : ''}</span>
                <span className="tp-xp-sub" style={{ display: 'block' }}>
                  {m.userId ? '已對應帳號' : '只有名字'}{m.defaultIncluded ? '' : ' · 新支出不預設包含'}{m.defaultShares !== 1 ? ` · 預設 ${m.defaultShares} 份` : ''}
                </span>
              </span>
              <Icon name="chevron-right" />
            </button>
          </div>
        ))}
      </div>
      <div className="tp-xp-sub" style={{ margin: '0 4px' }}>行程的 owner 與旅伴會自動加入。沒有帳號的同行者可以只用名字新增。</div>
    </div>
  );
}

export function MemberEditor({ ledger, member, draft, onChange, readOnly, onDelete }: {
  ledger: ExpenseLedger;
  member: ExpenseMember | null;
  draft: MemberDraft;
  onChange: (next: MemberDraft) => void;
  readOnly: boolean;
  onDelete?: () => void;
}) {
  const accounts = linkableAccounts(ledger, member);
  return (
    <div className="tp-xp-op" data-testid="expense-member-editor">
      <div className="tp-xp-group">
        <div className="tp-xp-field">
          <label htmlFor="tp-xp-member-name">名字</label>
          <input id="tp-xp-member-name" className="tp-xp-text" maxLength={50} value={draft.name} readOnly={readOnly}
            onChange={(e) => onChange({ ...draft, name: e.target.value })} data-testid="expense-member-name" />
        </div>
        <div className="tp-xp-field">
          <span className="tp-xp-label">對應帳號</span>
          <select className="tp-xp-pop" aria-label="對應帳號" value={draft.userId} disabled={readOnly || !member}
            onChange={(e) => onChange({ ...draft, userId: e.target.value })}>
            <option value="">不對應</option>
            {accounts.map((a) => <option key={a.userId} value={a.userId}>{a.name}</option>)}
          </select>
        </div>
      </div>
      <div className="tp-xp-group">
        <div className="tp-xp-field">
          <label htmlFor="tp-xp-member-included">新支出預設包含</label>
          <input id="tp-xp-member-included" type="checkbox" role="switch" className="tp-xp-switch" checked={draft.defaultIncluded} disabled={readOnly}
            onChange={(e) => onChange({ ...draft, defaultIncluded: e.target.checked })} />
        </div>
        <div className="tp-xp-field">
          <label htmlFor="tp-xp-member-shares">預設份數</label>
          <input id="tp-xp-member-shares" type="number" min={1} step={1} inputMode="numeric" className="tp-xp-num" value={draft.defaultShares} readOnly={readOnly}
            onChange={(e) => onChange({ ...draft, defaultShares: e.target.value })} />
        </div>
      </div>
      {member && !readOnly && <div className="tp-xp-sub" style={{ margin: '0 4px' }}>對應到旅伴的帳號後，這位成員記的帳會算在那位旅伴身上；行程自動帶入的同一人會合併成這一位。</div>}
      {onDelete && (
        <div className="tp-xp-group">
          <button type="button" className="tp-xp-destructive tp-btn tp-btn-destructive tp-btn-block" onClick={onDelete} data-testid="expense-member-delete">刪除成員</button>
        </div>
      )}
    </div>
  );
}
