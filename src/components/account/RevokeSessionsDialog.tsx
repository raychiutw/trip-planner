/** 登出其他裝置前的確認：要輸入目前密碼（#1928）。用條件掛載開關，關閉就清掉密碼。 */
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import ConfirmModal from '../shared/ConfirmModal';
import { useAccountPreview } from '../../hooks/useAccountPreview';
import { typedApiRaw } from '../../lib/api/typed';
import { ApiError, formatWait } from '../../lib/errors';
import { ERROR_MESSAGES } from '../../types/api';

const SCOPED_STYLES = `
.tp-revoke-body { margin-bottom: 20px; }
.tp-revoke-field { display: flex; flex-direction: column; gap: 8px; text-align: left; }
.tp-revoke-field label { font-size: var(--font-size-footnote); font-weight: 600; color: var(--color-foreground); }
.tp-revoke-note { margin: 0; font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-foreground); }
.tp-revoke-error { margin: 0; font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-destructive); }
.tp-revoke-note + .tp-btn, .tp-revoke-error + .tp-btn { margin-top: 12px; }
`;

interface RevokeSessionsDialogProps {
  /** 要登出的那一台；不給就是其他所有裝置。 */
  device?: { sid: string; name: string };
  onRevoked: () => void;
  /** 那台裝置在送出前已經登出。 */
  onGone?: () => void;
  onCancel: () => void;
}

type Failure = { message: string; password?: boolean };

export default function RevokeSessionsDialog({ device, onRevoked, onGone, onCancel }: RevokeSessionsDialogProps) {
  const { status, preview, reload } = useAccountPreview(true);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [rejectedNoPassword, setRejectedNoPassword] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const noPassword = rejectedNoPassword || preview?.hasPassword === false;
  const canAsk = !noPassword && preview?.hasPassword === true;

  useLayoutEffect(() => { if (failure?.password) inputRef.current?.focus(); }, [failure]);

  async function submit() {
    if (busy || !canAsk || !password) return;
    if (!navigator.onLine) { setFailure({ message: '目前離線，連線後才能登出裝置。' }); return; }
    setBusy(true);
    setFailure(null);
    const body = { password };
    try {
      const res = device
        ? await typedApiRaw.delete('/api/account/sessions/{sid}', { path: { sid: device.sid }, body })
        : await typedApiRaw.delete('/api/account/sessions', { body });
      if (!res.ok) throw ApiError.fromResult(res);
      onRevoked();
    } catch (err) {
      setBusy(false);
      const code = err instanceof ApiError ? err.code : null;
      if (code === 'SESSION_REVOKE_PASSWORD_INVALID') {
        setFailure({ message: ERROR_MESSAGES[code], password: true });
      } else if (code === 'SESSION_REVOKE_RATE_LIMITED') {
        const wait = (err as ApiError).retryAfter;
        setFailure({ message: wait ? `嘗試次數過多，請在 ${formatWait(wait)}後再試` : ERROR_MESSAGES[code] });
      } else if (code === 'SESSION_REVOKE_NO_PASSWORD') {
        setPassword('');
        setRejectedNoPassword(true);
      } else if (device && onGone && err instanceof ApiError && err.status === 404) {
        onGone();
      } else {
        setFailure({ message: device ? '登出此裝置失敗，該裝置可能仍保持登入。' : '登出其他裝置失敗，其他裝置可能仍保持登入。' });
      }
    }
  }

  return (
    <ConfirmModal
      open
      title={device ? `登出 ${device.name}？` : '登出其他所有裝置？'}
      message={device
        ? '這會立即移除此裝置的登入狀態，之後必須重新登入。這項操作無法復原。'
        : '目前裝置不受影響。其他登入過的瀏覽器 / 手機都會立即跳回登入畫面。'}
      confirmLabel={device ? '登出' : '登出其他所有裝置'}
      busy={busy}
      confirmDisabled={!canAsk || !password}
      onConfirm={() => void submit()}
      onCancel={onCancel}
    >
      <style>{SCOPED_STYLES}</style>
      <div className="tp-revoke-body">
        {noPassword && (
          <>
            <p className="tp-revoke-note" role="alert">此帳號沒有設定密碼，要先設定密碼才能登出其他裝置。</p>
            <a className="tp-btn tp-btn-block" href="/login/forgot">設定密碼</a>
          </>
        )}
        {!noPassword && !preview && status !== 'error' && <p className="tp-revoke-note" role="status">正在確認帳號⋯</p>}
        {!noPassword && !preview && status === 'error' && (
          <div role="alert">
            <p className="tp-revoke-error">無法確認帳號是否有密碼，請稍後再試</p>
            <button type="button" className="tp-btn tp-btn-block" onClick={() => void reload()}>重試</button>
          </div>
        )}
        {canAsk && (
          <form className="tp-revoke-field" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void submit(); }}>
            <label htmlFor="tp-revoke-password">目前密碼</label>
            <input
              ref={inputRef}
              id="tp-revoke-password"
              className="tp-input-long"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setFailure(null); }}
              readOnly={busy}
              aria-invalid={failure?.password || undefined}
              aria-describedby={failure ? 'tp-revoke-error' : undefined}
              data-testid="revoke-password"
            />
            {failure && <p className="tp-revoke-error" id="tp-revoke-error" role="alert">{failure.message}</p>}
          </form>
        )}
      </div>
    </ConfirmModal>
  );
}
