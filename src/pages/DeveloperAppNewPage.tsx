/**
 * DeveloperAppNewPage — 建立新 OAuth client 全頁 form
 *
 * Route: /developer/apps/new
 *
 * 2026-05-03 modal-to-fullpage migration (PR series 5/N): 從原
 * src/pages/DeveloperAppsPage.tsx createDeveloperAppModal block 抽出。
 * 9+ field form (app_name + redirect_uris textarea + client_type radio cards
 * + scopes checkboxes) 是 DESIGN.md 2026-05-03「複雜 form 流程必走全頁」
 * 規範範圍。Form submit 成功後，secret reveal 仍以 modal-style 呈現 (critical
 * attention UX，DESIGN.md 允許 confirm-style modal 例外)，「我已複製，繼續」
 * → navigate 回 /developer/apps + dispatch tp-developer-app-created event
 * 讓列表頁 refresh。
 *
 * 結構: AppShell + sticky TitleBar(✕ + 「建立新應用」 + ✓) + form (name + redirect_uris +
 *       client_type radio + scopes checkbox + InlineError) + secret modal
 *       (driven by submit success state)。
 */
import { useRef, useState } from 'react';
import { useSheetBehavior } from '../hooks/useSheetBehavior';
import { useNavigate } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useNavigateBack } from '../hooks/useNavigateBack';
import { typedApi, unwrap } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import { routes } from '../lib/routes';
import { EVENT } from '../lib/events';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import TitleBar from '../components/shell/TitleBar';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { FormCheckRow, FormChoiceRow, FormGroup, FormTextAreaRow, FormTextRow } from '../components/form/FormRows';
import InlineError from '../components/shared/InlineError';

const SCOPED_STYLES = `
.tp-dev-new-shell {
  min-height: 100dvh;
  background: var(--color-background);
}
.tp-dev-new-inner { max-width: 560px; margin: 0 auto; padding: 16px 16px 96px; }

/* Secret reveal modal — 沿用原 DeveloperAppsPage block，critical attention UX */
.tp-modal-backdrop {
  position: fixed; inset: 0;
  background: rgba(15, 18, 24, 0.45);
  display: grid; place-items: center;
  z-index: 200; padding: 16px;
}
.tp-modal {
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  width: 100%; max-width: 540px;
  max-height: 90dvh; overflow-y: auto;
  box-shadow: 0 12px 48px rgba(15, 18, 24, 0.18);
}
.tp-modal-header {
  padding: 24px 28px 16px;
  border-bottom: 1px solid var(--color-border);
}
.tp-modal-header h3 {
  font-size: var(--font-size-headline); font-weight: 800;
  margin: 0 0 4px;
}
.tp-modal-header p {
  font-size: var(--font-size-footnote); color: var(--color-muted);
  margin: 0;
}
.tp-modal-body { padding: 24px 28px; }
.tp-modal-footer {
  padding: 16px 24px 24px;
  display: flex; gap: 8px;
}
.tp-modal-footer .tp-btn { flex: 1; }

.tp-secret-icon-circle {
  width: 56px; height: 56px;
  border-radius: var(--radius-full);
  background: var(--color-success-bg);
  color: var(--color-success);
  display: grid; place-items: center;
  margin: 0 auto 12px;
}
.tp-secret-icon-circle svg { width: 28px; height: 28px; }

.tp-code-block {
  background: var(--color-background);
  color: var(--color-foreground);
  font-family: 'SF Mono', ui-monospace, monospace;
  font-size: var(--font-size-caption);
  padding: 12px 16px;
  border-radius: var(--radius-md);
  overflow-x: auto;
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; word-break: break-all;
}
.tp-code-block code { flex: 1; user-select: all; }
.tp-secret-warning {
  font-size: var(--font-size-caption);
  color: var(--color-warning-deep);
  margin-top: 4px;
}
`;

interface NewAppResult {
  client_id: string;
  client_secret: string | null;
  app_name: string;
  client_type: string;
  status: string;
  redirect_uris: string[];
  allowed_scopes: string[];
}

const SCOPE_OPTIONS: Array<{ key: string; detail: string; default?: boolean }> = [
  { key: 'openid', detail: 'OIDC 識別', default: true },
  { key: 'profile', detail: '名稱與頭像', default: true },
  { key: 'email', detail: '電子郵件地址', default: true },
  { key: 'offline_access', detail: '離線存取' },
];

export default function DeveloperAppNewPage() {
  const auth = useRequireAuth();
  const { user } = useCurrentUser();
  const navigate = useNavigate();
  const handleCancel = useNavigateBack(routes.developerApps());

  const [form, setForm] = useState({
    app_name: '',
    redirect_uris: '',
    client_type: 'public' as 'public' | 'confidential',
    scopes: new Set(SCOPE_OPTIONS.filter((o) => o.default).map((o) => o.key)),
  });
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [secretResult, setSecretResult] = useState<NewAppResult | null>(null);
  const [copyState, setCopyState] = useState<{ field: 'id' | 'secret'; success: boolean } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const focusUris = () => formRef.current?.querySelector('textarea')?.focus();
  const uriError = createError?.startsWith('Redirect URI') ?? false;

  function toggleScope(key: string) {
    setForm((f) => {
      const next = new Set(f.scopes);
      if (next.has(key)) next.delete(key); else next.add(key);
      return { ...f, scopes: next };
    });
  }

  async function handleSubmit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setCreateError(null);
    const uriLines = form.redirect_uris.split('\n')
      .map((value, index) => ({ value: value.trim(), line: index + 1 }))
      .filter(({ value }) => value.length > 0);
    const redirect_uris = uriLines.map(({ value }) => value);
    if (form.app_name.trim().length < 2) {
      setCreateError('app_name 至少 2 字');
      return;
    }
    if (redirect_uris.length === 0) {
      setCreateError('Redirect URI 至少需要 1 個');
      focusUris();
      return;
    }
    setSubmitting(true);
    try {
      const result = unwrap(await typedApi.post('/api/dev/apps', {
        body: {
          app_name: form.app_name.trim(),
          client_type: form.client_type,
          redirect_uris,
          // 表單的 scope 來自 SCOPE_OPTIONS 固定清單；契約的型別是 enum，這裡只斷言為該 enum
          allowed_scopes: Array.from(form.scopes) as Array<'email' | 'openid' | 'profile' | 'offline_access'>,
        },
      })) as unknown as NewAppResult;
      setSecretResult(result);
    } catch (err) {
      if (err instanceof ApiError) {
        // ApiError.detail = backend `error.message` 人話；err.message = code (例 'invalid_redirect')
        const uriMatch = /^redirect_uris\[(\d+)\] (.+)$/.exec(err.detail ?? '');
        const isUriError = err.detail?.startsWith('redirect_uris') ?? false;
        setCreateError(uriMatch
          ? `Redirect URI 第 ${uriLines[Number(uriMatch[1])]?.line ?? Number(uriMatch[1]) + 1} 行：${uriMatch[2]}`
          : isUriError ? err.detail!.replace('redirect_uris', 'Redirect URIs') : err.detail ?? '建立失敗，請稍後再試。');
        if (isUriError) focusUris();
      } else {
        setCreateError('網路連線失敗，請稍後再試。');
      }
    } finally {
      setSubmitting(false);
    }
  }


  async function copy(field: 'id' | 'secret', value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState({ field, success: true });
    } catch {
      setCopyState({ field, success: false });
    }
  }

  function ackSecret() {
    setSecretResult(null);
    // Notify DeveloperAppsPage to refetch — listener 跑 GET /api/dev/apps 拿
    // 真實 server row。不傳 detail (PR #452 client-side fabricate row 有 race +
    // 假造 created_at 不可靠，改 always refetch)。
    window.dispatchEvent(new CustomEvent(EVENT.developerAppCreated));
    navigate(routes.developerApps());
  }

  /*
   * Secret modal 的 sheet 引擎（#1150 story 6）：它宣告 `aria-modal="true"` 卻沒有 focus
   * trap —— 鍵盤使用者一路 Tab 會跑到被 backdrop 遮住的表單上，而螢幕閱讀器已經照
   * aria-modal 把那些藏起來了。
   *
   * `canDismiss: false` 是刻意的：client_secret 是 server 回應的**一次性** state，
   * 一個誤按的 Escape 就永久丟失。只能走「我已複製，繼續」。
   * 初始焦點留在 panel（引擎預設）而不是確認鈕 —— 一開就聚焦確認鈕的話，一個
   * 順手的 Enter 會在使用者複製到 secret 之前就把它關掉。
   */
  const { panelRef, backdropRef, handlePanelKeyDown } = useSheetBehavior(
    secretResult !== null,
    ackSecret,
    { canDismiss: false },
  );

  if (!auth.user) return null;

  return (
    <AppShell
      sidebar={<DesktopSidebarConnected />}
      main={<>
        <style>{SCOPED_STYLES}</style>
        <div className="tp-dev-new-shell" data-testid="dev-app-new-page">
          <TitleBar
            title="建立新應用"
            cancel={handleCancel}
            dirty={!!form.app_name.trim() || !!form.redirect_uris.trim()}
            confirm={{ label: '建立', onPress: () => void handleSubmit(), busy: submitting, testId: 'dev-app-new-submit' }}
          />
          <form className="tp-dev-new-inner" ref={formRef} onSubmit={handleSubmit} noValidate>
            {createError && !uriError && <InlineError message={createError} testId="dev-app-new-error" />}
            <FormGroup title="應用程式名稱" note="使用者會在同意畫面看到。">
              <FormTextRow label="應用程式名稱" value={form.app_name} onChange={(app_name) => setForm({ ...form, app_name })} placeholder="必填" maxLength={80} testId="dev-app-new-name" />
            </FormGroup>
            <FormGroup title="重新導向 URI" note="每行一個，只接受 HTTPS（localhost 例外）。">
              <FormTextAreaRow label="重新導向 URI" value={form.redirect_uris} onChange={(redirect_uris) => setForm({ ...form, redirect_uris })} autoCapitalize="none" spellCheck={false} placeholder="https://your-app.com/auth/callback" testId="dev-app-new-uris" aria-invalid={uriError || undefined} aria-describedby={uriError ? 'dev-app-new-error' : undefined} />
            </FormGroup>
            {uriError && <InlineError message={createError!} testId="dev-app-new-error" />}
            <FormGroup title="類型" note="建立後不能變更。">
              <FormChoiceRow name="client_type" label="Public" detail="App 端／SPA：沒有 secret，強制使用 PKCE" checked={form.client_type === 'public'} onSelect={() => setForm({ ...form, client_type: 'public' })} testId="dev-app-new-type-public" />
              <FormChoiceRow name="client_type" label="Confidential" detail="Server-side：會產生 client_secret" checked={form.client_type === 'confidential'} onSelect={() => setForm({ ...form, client_type: 'confidential' })} testId="dev-app-new-type-confidential" />
            </FormGroup>
            <FormGroup title="申請的權限">
              {SCOPE_OPTIONS.map(({ key, detail }) => (
                <FormCheckRow key={key} label={key} detail={detail} checked={form.scopes.has(key)} onChange={() => toggleScope(key)} testId={`dev-app-new-scope-${key}`} />
              ))}
            </FormGroup>
            <button type="submit" hidden tabIndex={-1} />
          </form>
        </div>

        {/* Secret reveal — 沿用 modal-style 是 critical attention UX 例外
          * (DESIGN.md 允許 confirm-style modal)。secret 是 server response 一次性
          * client-side state，不適合走 page (back / share / refresh 都會丟資料)。 */}
        {secretResult && (
          <div ref={backdropRef} className="tp-modal-backdrop" data-testid="dev-app-new-secret-modal">
            {/* role="dialog" + aria-modal 掛在 panel 而非 backdrop —— dialog 的邊界是面板本身；
              * 掛在 backdrop 上會把遮罩也算進對話框範圍。順帶補 aria-label，原本這個
              * role="dialog" 沒有可及名稱、螢幕閱讀器只會念「dialog」。 */}
            <div
              ref={panelRef}
              tabIndex={-1}
              className="tp-modal"
              role="dialog"
              aria-modal="true"
              aria-label="應用程式憑證"
              onKeyDown={handlePanelKeyDown}
            >
              <div className="tp-modal-header" style={{ textAlign: 'center' }}>
                <div className="tp-secret-icon-circle" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
                <h3>應用建立成功</h3>
                <p>{secretResult.client_secret ? '請立即複製 client_secret — 為了安全，這是它唯一一次顯示' : 'Client ID 已產生'}</p>
              </div>
              <div className="tp-modal-body">
                <div className="tp-form-row" style={{ marginBottom: '12px' }}>
                  <label>Client ID</label>
                  <div className="tp-code-block">
                    <code data-testid="dev-app-new-secret-client-id">{secretResult.client_id}</code>
                    <button type="button" onClick={() => void copy('id', secretResult.client_id)}>
                      {copyState?.field === 'id' ? (copyState.success ? '已複製' : '複製失敗') : '複製'}
                    </button>
                  </div>
                </div>
                {secretResult.client_secret && (
                  <div className="tp-form-row">
                    <label style={{ color: 'var(--color-destructive)' }}>Client Secret</label>
                    <div className="tp-code-block tp-code-block-secret">
                      <code data-testid="dev-app-new-secret-client-secret">{secretResult.client_secret}</code>
                      <button type="button" onClick={() => void copy('secret', secretResult.client_secret as string)}>
                        {copyState?.field === 'secret' ? (copyState.success ? '已複製' : '複製失敗') : '複製'}
                      </button>
                    </div>
                    <div className="tp-secret-warning">
                      {copyState?.field === 'secret' && !copyState.success
                        ? '複製失敗，請選取上方 secret 手動複製並妥善保存。此 secret 不會再顯示。'
                        : '⚠ 此 secret 不會再顯示。請存到密碼管理器或環境變數。'}
                    </div>
                  </div>
                )}
              </div>
              <div className="tp-modal-footer">
                <button
                  type="button"
                  className="tp-btn tp-btn-primary tp-btn-block"
                  onClick={ackSecret}
                  data-testid="dev-app-new-secret-acknowledge"
                >
                  我已保存憑證，返回應用列表
                </button>
              </div>
            </div>
          </div>
        )}
      </>}
      bottomNav={<GlobalBottomNav authed={user !== null} />}
    />
  );
}
