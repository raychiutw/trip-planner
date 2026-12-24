import { useState, type ReactNode } from 'react';
import FormSheet from '../form/FormSheet';
import { FormGroup, FormRow, FormStepperRow, FormSwitchRow, FormTextRow } from '../form/FormRows';
import { TripSelect } from '../TripSelect';
import { Avatar } from './ExpenseDetail';
import { visibleMembers } from '../../lib/expense/expenseDraft';
import type { ExpenseLedger, ExpenseMember } from '../../lib/expense/types';

export interface MemberDraft {
  name: string;
  userId: string;
  defaultIncluded: boolean;
  defaultShares: number;
}

export function memberDraftOf(member: ExpenseMember | null): MemberDraft {
  return member
    ? { name: member.name, userId: member.userId ?? '', defaultIncluded: member.defaultIncluded, defaultShares: member.defaultShares }
    : { name: '', userId: '', defaultIncluded: true, defaultShares: 1 };
}

export function memberDraftValid(draft: MemberDraft): boolean {
  const name = draft.name.trim();
  return name.length >= 1 && [...name].length <= 50;
}

export function linkableAccounts(ledger: ExpenseLedger, member: ExpenseMember | null): { userId: string; name: string }[] {
  const out = ledger.members
    .filter((m) => m.userId && m.id !== member?.id && m.version === 0 && !ledger.members.some((o) => o.version > 0 && o.userId === m.userId))
    .map((m) => ({ userId: m.userId!, name: m.name }));
  if (member?.userId) out.unshift({ userId: member.userId, name: member.name });
  return out;
}

export function MemberList({ ledger, onOpen, missing, alert }: { ledger: ExpenseLedger; onOpen: (id: string) => void; missing: boolean; alert?: ReactNode }) {
  return (
    <div className="tp-xp-op" data-testid="expense-members">
      {alert}
      {missing && <p className="tp-form-status" role="status">找不到這位成員，可能已被刪除。</p>}
      <FormGroup note="行程的擁有者與旅伴會自動加入。沒有帳號的同行者可以只用名字新增。">
        {visibleMembers(ledger).map((m) => (
          <FormRow
            key={m.id}
            testId="expense-member-row"
            leading={<Avatar name={m.name} linked={!!m.userId} />}
            label={`${m.name}${m.id === ledger.myMemberId ? '（你）' : ''}`}
            detail={`${m.userId ? '行程成員' : '沒有帳號'}${m.defaultIncluded ? '' : ' · 新支出不預設包含'}`}
            value={`${m.defaultShares} 份`}
            onPress={() => onOpen(m.id)}
          />
        ))}
      </FormGroup>
    </div>
  );
}

const NOT_LINKED = 'none';
const MAX_SHARES = 999_999;

export function MemberSheet({ ledger, member, readOnly, unsynced, onSubmit, onClose, onDelete }: {
  ledger: ExpenseLedger;
  member: ExpenseMember | null;
  readOnly: boolean;
  unsynced: boolean;
  onSubmit: (draft: MemberDraft) => Promise<boolean>;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [initial] = useState(() => memberDraftOf(member));
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<MemberDraft>) => setDraft({ ...draft, ...patch });
  const accounts = linkableAccounts(ledger, member);
  const accountName = accounts.find((a) => a.userId === draft.userId)?.name ?? '不對應';
  const submit = async () => {
    if (busy || !memberDraftValid(draft)) return;
    setBusy(true);
    setError(null);
    if (await onSubmit(draft)) return;
    setBusy(false);
    setError('沒有存到，你沒有這趟行程分帳的修改權限。');
  };

  if (readOnly) {
    return (
      <FormSheet title="分帳成員" testId="expense-member-editor" onClose={onClose}>
        <FormGroup note={unsynced ? '這位成員還沒同步，同步後才能修改。' : undefined}>
          <FormRow label="名字" value={draft.name} />
          <FormRow label="對應帳號" value={accountName} />
        </FormGroup>
        <FormGroup title="新支出">
          <FormRow label="預設包含" value={draft.defaultIncluded ? '是' : '否'} />
          <FormRow label="預設份數" value={`${draft.defaultShares} 份`} />
        </FormGroup>
      </FormSheet>
    );
  }

  return (
    <FormSheet
      title={member ? '編輯分帳成員' : '新增分帳成員'}
      testId="expense-member-editor"
      onClose={onClose}
      submit={{ label: member ? '儲存' : '加入', onSubmit: () => void submit(), disabled: !memberDraftValid(draft), busy, testId: 'expense-member-save' }}
      dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
      error={error}
    >
      <FormGroup note={member ? '對應到旅伴的帳號後，這位成員記的帳會算在那位旅伴身上；行程自動帶入的同一人會合併成這一位。' : undefined}>
        <FormTextRow label="名字" placeholder="名字" maxLength={50} autoComplete="off" value={draft.name} onChange={(name) => set({ name })} testId="expense-member-name" />
        {member && (
          <FormRow label="對應帳號" accessory={
            <TripSelect variant="menu" ariaLabel="對應帳號" value={draft.userId || NOT_LINKED} options={[{ value: NOT_LINKED, label: '不對應' }, ...accounts.map((a) => ({ value: a.userId, label: a.name }))]}
              onChange={(value) => set({ userId: value === NOT_LINKED ? '' : value })} />
          } />
        )}
      </FormGroup>
      <FormGroup title="新支出" note="用「份數」分攤時的起始值，例如一家三口設 3。">
        <FormSwitchRow label="預設包含" checked={draft.defaultIncluded} onChange={(defaultIncluded) => set({ defaultIncluded })} />
        <FormStepperRow label="預設份數" unit="份" min={1} max={MAX_SHARES} value={draft.defaultShares} onChange={(defaultShares) => set({ defaultShares })} />
      </FormGroup>
      {onDelete && <FormGroup><FormRow label="刪除這位成員" action danger onPress={onDelete} testId="expense-member-delete" /></FormGroup>}
    </FormSheet>
  );
}
