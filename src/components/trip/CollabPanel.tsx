/**
 * CollabPanel — 共編頁的成員、邀請與確認框；標題列由 CollabPage 負責。只有擁有者看得到。
 */
import React, { useEffect, useRef, useState } from 'react';
import { apiErrorMessage, typedApiRaw } from '../../lib/api/typed';
import { usePermissions } from '../../hooks/usePermissions';
import type { CollabRole } from '../../types/api';
import { FormGroup, FormRow, FormTextRow } from '../form/FormRows';
import { TripSelect } from '../TripSelect';
import { showToast } from '../shared/Toast';
import ConfirmModal from '../shared/ConfirmModal';
import ErrorBanner from '../shared/ErrorBanner';

type AddRole = 'member' | 'viewer';
type EditableRole = 'member' | 'viewer'; // 可由 owner 切換的 role

/** 後端錯誤可能是 `{ error: '字串' }` 或 `{ error: { message | detail } }`；都不是時用 fallback。 */
function permissionErrorMessage(error: unknown, fallback: string): string {
  const errObj = (error as { error?: unknown } | null | undefined)?.error;
  if (typeof errObj === 'string') return errObj;
  const o = errObj as { message?: string; detail?: string } | null | undefined;
  return o?.message ?? o?.detail ?? fallback;
}

const ROLE_LABEL: Record<CollabRole, string> = { owner: '擁有者', member: '共編成員', viewer: '檢視成員' };
const ROLE_OPTIONS = (['member', 'viewer'] as const).map((value) => ({ value, label: ROLE_LABEL[value] }));

export interface CollabPanelProps {
  /** Trip 主鍵;空字串表示尚未 resolve(例如 trip-select 未選),panel 顯示 placeholder。 */
  tripId: string;
  /** 目前登入者的信箱，用來標示「（你）」。 */
  myEmail: string;
}

export default function CollabPanel({ tripId, myEmail }: CollabPanelProps) {
  const tripIdRef = useRef(tripId);
  useEffect(() => { tripIdRef.current = tripId; }, [tripId]);

  const { permissions, pendingInvitations, permLoading, permError, loadPermissions } = usePermissions(
    tripIdRef as React.RefObject<string>,
  );
  const [email, setEmail] = useState('');
  const [addRole, setAddRole] = useState<AddRole>('member');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [changingRoleId, setChangingRoleId] = useState<number | null>(null);
  const [roleError, setRoleError] = useState('');
  const [removeTarget, setRemoveTarget] = useState<{ id: number; email: string } | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [removeError, setRemoveError] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<string | null>(null);
  const [revokingEmail, setRevokingEmail] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState('');

  useEffect(() => {
    if (tripId) loadPermissions(tripId);
  }, [tripId, loadPermissions]);

  async function handleAdd() {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !tripId || adding) return;
    setAddError('');
    setAdding(true);
    try {
      const r = await typedApiRaw.post('/api/permissions', { body: { email: trimmed, tripId, role: addRole } });
      if (r.status === 201) {
        const data = r.data as { status?: string } | null | undefined;
        const successMsg = data?.status === 'invitation_sent'
          ? `邀請信已寄至 ${trimmed}`
          : `已新增 ${trimmed}`;
        showToast(successMsg, 'success');
        setEmail('');
        setAddRole('member');
        loadPermissions(tripId);
        return;
      }
      if (r.status === 409) {
        throw new Error(apiErrorMessage(r.error, '此電子郵件已有權限或待回覆邀請'));
      }
      if (r.status === 403) throw new Error('僅行程擁有者或管理者可操作');
      throw new Error(permissionErrorMessage(r.error, '新增失敗'));
    } catch (err) {
      setAddError(`新增未完成：${(err as Error).message}。電子郵件已保留，請重試。`);
    } finally {
      setAdding(false);
    }
  }

  async function handleChangeRole(id: number, newRole: EditableRole) {
    setRoleError('');
    setChangingRoleId(id);
    try {
      const r = await typedApiRaw.patch('/api/permissions/{id}', { path: { id: String(id) }, body: { role: newRole } });
      if (!r.ok) throw new Error(permissionErrorMessage(r.error, '修改角色失敗'));
      showToast(`已改為${ROLE_LABEL[newRole]}`, 'success');
      loadPermissions(tripId);
    } catch (err) {
      setRoleError(`角色未變更：${(err as Error).message}。請重試。`);
    } finally {
      setChangingRoleId(null);
    }
  }

  async function confirmRemove() {
    if (!removeTarget) return;
    const { id, email: permEmail } = removeTarget;
    setRemoveError('');
    setRemovingId(id);
    try {
      const r = await typedApiRaw.delete('/api/permissions/{id}', { path: { id: String(id) } });
      if (!r.ok) throw new Error(permissionErrorMessage(r.error, '移除失敗'));
      showToast(`已移除 ${permEmail}`, 'success');
      loadPermissions(tripId);
      setRemoveTarget(null);
    } catch (err) {
      setRemoveError(`移除未完成：${(err as Error).message}。成員仍在清單中，請重試。`);
    } finally {
      setRemovingId(null);
    }
  }

  async function confirmRevokeInvite() {
    if (!revokeTarget) return;
    const invitedEmail = revokeTarget;
    setRevokeError('');
    setRevokingEmail(invitedEmail);
    try {
      const r = await typedApiRaw.post('/api/invitations/revoke', { body: { tripId, email: invitedEmail } });
      if (!r.ok) throw new Error(apiErrorMessage(r.error, '撤銷失敗'));
      showToast(`已撤銷對 ${invitedEmail} 的邀請`, 'success');
      loadPermissions(tripId);
      setRevokeTarget(null);
    } catch (err) {
      setRevokeError(`撤銷未完成：${(err as Error).message}。邀請仍在清單中，請重試。`);
    } finally {
      setRevokingEmail(null);
    }
  }

  if (!tripId) return <p className="tp-form-status" data-testid="collab-panel">請先選擇行程</p>;

  const ready = !permLoading && !permError;
  return (
    <div data-testid="collab-panel">
      <FormGroup title="成員" note={roleError || '共編成員可以檢視與編輯，檢視成員只能檢視。'} noteTone={roleError ? 'error' : undefined}>
        {permLoading && <p className="tp-form-status" role="status">載入中…</p>}
        {!permLoading && permError && <p className="tp-form-status" role="alert">{permError}</p>}
        {ready && permissions.length === 0 && <p className="tp-form-status">尚未授權任何成員，可在下方邀請。</p>}
        {ready && permissions.map((p) => {
          const name = p.displayName?.trim() || p.email;
          return (
            <FormRow
              key={p.id}
              testId={`collab-row-${p.id}`}
              label={p.email.toLowerCase() === myEmail.toLowerCase() ? `${name}（你）` : name}
              detail={name === p.email ? undefined : p.email}
              value={p.role === 'owner' ? ROLE_LABEL.owner : undefined}
              accessory={p.role !== 'owner' && (
                <>
                  <TripSelect variant="menu" ariaLabel={`${name}的角色`} value={p.role} options={ROLE_OPTIONS} onChange={(role) => { if (role !== p.role) void handleChangeRole(p.id, role as EditableRole); }} disabled={changingRoleId === p.id} />
                  <button
                    type="button"
                    className="tp-btn tp-btn-inline tp-btn-destructive"
                    aria-label={`移除 ${p.email}`}
                    disabled={removingId === p.id}
                    onClick={() => { setRemoveError(''); setRemoveTarget({ id: p.id, email: p.email }); }}
                    data-testid={`collab-remove-${p.id}`}
                  >
                    移除
                  </button>
                </>
              )}
            />
          );
        })}
      </FormGroup>

      {ready && pendingInvitations.length > 0 && (
        <FormGroup title="待接受邀請" testId="collab-pending-section">
          {pendingInvitations.map((inv) => (
            <FormRow
              key={inv.id}
              testId={`pending-row-${inv.invitedEmail}`}
              label={inv.invitedEmail}
              detail={inv.isExpired ? '已過期' : inv.daysRemaining > 0 ? `剩 ${inv.daysRemaining} 天` : '今日到期'}
              accessory={(
                <button
                  type="button"
                  className="tp-btn tp-btn-inline tp-btn-destructive"
                  aria-label={`撤銷對 ${inv.invitedEmail} 的邀請`}
                  disabled={revokingEmail === inv.invitedEmail}
                  onClick={() => { setRevokeError(''); setRevokeTarget(inv.invitedEmail); }}
                  data-testid={`pending-revoke-${inv.invitedEmail}`}
                >
                  撤銷
                </button>
              )}
            />
          ))}
        </FormGroup>
      )}

      {ready && (
        <form onSubmit={(e) => { e.preventDefault(); void handleAdd(); }} noValidate>
          {addError && <ErrorBanner message={addError} testId="collab-add-error" />}
          <FormGroup title="邀請" note="對方下次登入時，會在自己的行程清單看到這個行程。">
            <FormTextRow label="新成員的電子郵件" type="email" inputMode="email" autoComplete="email" placeholder="電子郵件" value={email} onChange={setEmail} testId="collab-add-email" />
            <FormRow label="角色" accessory={<TripSelect variant="menu" ariaLabel="角色" value={addRole} options={ROLE_OPTIONS} onChange={(role) => setAddRole(role as AddRole)} />} />
            <button type="submit" className="tp-form-line is-action" disabled={adding || !email.trim()} data-testid="collab-add-submit">
              <span className="tp-form-line-label">{adding ? '送出中…' : '送出邀請'}</span>
            </button>
          </FormGroup>
        </form>
      )}

      <ConfirmModal
        open={!!removeTarget}
        title="移除共編成員"
        message={removeTarget ? `${removeTarget.email} 將失去此行程的存取權。確定移除？` : ''}
        confirmLabel="移除"
        busy={removingId !== null}
        onConfirm={() => void confirmRemove()}
        onCancel={() => setRemoveTarget(null)}
      >
        {removeError && <ErrorBanner message={removeError} testId="collab-remove-error" />}
      </ConfirmModal>
      <ConfirmModal
        open={!!revokeTarget}
        title="撤銷邀請"
        message={revokeTarget ? `對 ${revokeTarget} 的邀請將失效，對方收到的邀請信點下後會看到「邀請已撤銷」。` : ''}
        confirmLabel="撤銷"
        busy={revokingEmail !== null}
        onConfirm={() => void confirmRevokeInvite()}
        onCancel={() => setRevokeTarget(null)}
      >
        {revokeError && <ErrorBanner message={revokeError} testId="collab-revoke-error" />}
      </ConfirmModal>
    </div>
  );
}
