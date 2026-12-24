/** 編輯 OAuth 應用（#1927）：`/developer/apps/:clientId/edit`，疊在應用列表上的視窗。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import FormSheet from '../components/form/FormSheet';
import { FormCheckRow, FormGroup, FormRow, FormTextAreaRow, FormTextRow } from '../components/form/FormRows';
import ConfirmModal from '../components/shared/ConfirmModal';
import PageErrorState from '../components/shared/PageErrorState';
import { showToast } from '../components/shared/Toast';
import { useCloseSheet } from '../contexts/SheetRouteContext';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { typedApi, unwrap } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import { EVENT } from '../lib/events';
import type { components } from '../api/schema';

type App = components['schemas']['Account_DevApp'];
type PatchBody = components['schemas']['Account_DevAppPatchBody'];
type Field = 'app_name' | 'app_description' | 'homepage_url' | 'redirect_uris' | 'allowed_scopes';
interface Draft { name: string; description: string; homepage: string; uris: string; scopes: string[] }

const SCOPES = [
  { key: 'openid', detail: '識別您的身分（唯一 ID）' },
  { key: 'profile', detail: '基本個人資料（名稱、頭像）' },
  { key: 'email', detail: '您的電子郵件地址' },
  { key: 'offline_access', detail: '即使您離線也可存取（refresh token）' },
];
const FIELD_LABELS: Record<Field, string> = {
  app_name: '應用程式名稱', app_description: '描述', homepage_url: '首頁 URL', redirect_uris: '重新導向 URI', allowed_scopes: '申請的權限',
};
const FIELDS = Object.keys(FIELD_LABELS) as Field[];
const STATUS_LABELS: Record<string, string> = { active: '使用中', pending_review: '審核中', suspended: '已停用' };

const toDraft = (app: App): Draft => ({
  name: app.app_name, description: app.app_description ?? '', homepage: app.homepage_url ?? '',
  uris: app.redirect_uris.join('\n'), scopes: app.allowed_scopes,
});
const uriLines = (text: string) => text.split('\n').map((value, i) => ({ value: value.trim(), line: i + 1 })).filter(({ value }) => value);
const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v) => b.includes(v));

/** 只帶改過的欄位。 */
function changes(app: App, draft: Draft): PatchBody {
  const body: PatchBody = {};
  const uris = uriLines(draft.uris).map(({ value }) => value);
  if (draft.name.trim() !== app.app_name) body.app_name = draft.name.trim();
  if (draft.description.trim() !== (app.app_description ?? '')) body.app_description = draft.description.trim() || null;
  if (draft.homepage.trim() !== (app.homepage_url ?? '')) body.homepage_url = draft.homepage.trim() || null;
  if (uris.join('\n') !== app.redirect_uris.join('\n')) body.redirect_uris = uris;
  if (!sameList(draft.scopes, app.allowed_scopes)) {
    const known = SCOPES.map((s) => s.key);
    body.allowed_scopes = [
      ...known.filter((key) => draft.scopes.includes(key)),
      ...draft.scopes.filter((key) => !known.includes(key)),
    ] as PatchBody['allowed_scopes'];
  }
  return body;
}

/** api 的欄位錯誤（訊息以欄位名開頭）轉成該欄的說明；認不出欄位時回 null。 */
function fieldError(message: string | undefined, draft: Draft): Partial<Record<Field, string>> | null {
  const field = FIELDS.find((f) => message?.startsWith(f));
  if (!field || !message) return null;
  const uri = /^redirect_uris\[(\d+)\]\s*(.+)$/.exec(message);
  if (uri) return { redirect_uris: `第 ${uriLines(draft.uris)[Number(uri[1])]?.line ?? Number(uri[1]) + 1} 行不正確：${uri[2]}` };
  return { [field]: message.replace(field, FIELD_LABELS[field]) };
}

export default function DeveloperAppEditPage() {
  const { user } = useRequireAuth();
  const { clientId = '' } = useParams();
  const close = useCloseSheet();
  const [app, setApp] = useState<App | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<'missing' | 'failed' | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'suspend' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const signedIn = !!user;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const loaded = unwrap(await typedApi.get('/api/dev/apps/{client_id}', { path: { client_id: clientId } }));
      setApp(loaded);
      setDraft(toDraft(loaded));
    } catch (err) {
      setLoadError(err instanceof ApiError && err.status === 404 ? 'missing' : 'failed');
    }
  }, [clientId]);

  useEffect(() => { if (signedIn) void load(); }, [signedIn, load]);

  useEffect(() => {
    if (Object.keys(errors).length) contentRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  if (!user) return null;

  const body = app && draft ? changes(app, draft) : {};
  const dirty = Object.keys(body).length > 0;

  const edit = (field: Field, patch: Partial<Draft>) => {
    setDraft((prev) => prev && { ...prev, ...patch });
    setErrors(({ [field]: _cleared, ...rest }) => rest);
  };

  const finish = (message: string) => {
    window.dispatchEvent(new CustomEvent(EVENT.developerAppUpdated));
    showToast(message, 'success');
    close();
  };

  const save = async () => {
    if (!app || !draft || busy) return;
    const invalid: Partial<Record<Field, string>> = {};
    const name = draft.name.trim();
    if (name.length < 2 || name.length > 80) invalid.app_name = '名稱需 2-80 字';
    if (uriLines(draft.uris).length === 0) invalid.redirect_uris = '至少需要一個 Redirect URI';
    if (draft.scopes.length === 0) invalid.allowed_scopes = '至少需要一個 scope';
    setError(null);
    setErrors(invalid);
    if (Object.keys(invalid).length) return;
    setBusy('save');
    try {
      await typedApi.patch('/api/dev/apps/{client_id}', { path: { client_id: clientId }, body });
      finish(`已儲存 ${name}`);
    } catch (err) {
      setBusy(null);
      const known = err instanceof ApiError && err.status === 400 ? fieldError(err.detail, draft) : null;
      if (known) setErrors(known);
      else setError('儲存應用程式失敗，請稍後再試');
    }
  };

  const suspend = async () => {
    if (!app || busy) return;
    setBusy('suspend');
    setError(null);
    try {
      await typedApi.delete('/api/dev/apps/{client_id}', { path: { client_id: clientId } });
      finish(`已停用 ${app.app_name}`);
    } catch {
      setBusy(null);
      setConfirming(false);
      setError('停用應用程式失敗，請稍後再試');
    }
  };

  const toggleScope = (key: string, checked: boolean) => {
    if (draft) edit('allowed_scopes', { scopes: checked ? [...draft.scopes, key] : draft.scopes.filter((s) => s !== key) });
  };

  return (
    <>
      <FormSheet
        title="編輯 OAuth 應用"
        testId="dev-app-edit"
        routed
        onClose={close}
        submit={{ label: '儲存', onSubmit: () => void save(), disabled: !dirty, busy: busy !== null, testId: 'dev-app-edit-submit' }}
        dirty={dirty}
        error={error}
        errorTestId="dev-app-edit-error"
      >
        {!draft && !loadError && <FormGroup><FormRow label={<span role="status">載入中…</span>} /></FormGroup>}
        {loadError && (
          <PageErrorState
            title={loadError === 'missing' ? '找不到這個應用程式' : '無法載入應用程式'}
            message={loadError === 'missing' ? '它可能不存在，或不是你建立的。' : '資料暫時無法取得，請重試。'}
            onRetry={loadError === 'failed' ? () => void load() : undefined}
            testId="dev-app-edit-load-error"
          />
        )}
        {app && draft && (
          <div ref={contentRef}>
            <FormGroup title="應用程式名稱">
              <FormTextRow label="應用程式名稱" value={draft.name} onChange={(name) => edit('app_name', { name })} error={errors.app_name} placeholder="必填" testId="dev-app-edit-name" />
            </FormGroup>
            <FormGroup title="描述（選填）">
              <FormTextAreaRow label="描述" value={draft.description} onChange={(description) => edit('app_description', { description })} error={errors.app_description} placeholder="這個應用做什麼" testId="dev-app-edit-description" />
            </FormGroup>
            <FormGroup title="首頁 URL（選填）">
              <FormTextRow label="首頁 URL" type="url" inputMode="url" value={draft.homepage} onChange={(homepage) => edit('homepage_url', { homepage })} error={errors.homepage_url} placeholder="https://" testId="dev-app-edit-homepage" />
            </FormGroup>
            <FormGroup title="重新導向 URI" note="每行一個 URI">
              <FormTextAreaRow label="重新導向 URI" value={draft.uris} onChange={(uris) => edit('redirect_uris', { uris })} error={errors.redirect_uris} autoCapitalize="none" spellCheck={false} placeholder="https://your-app.com/auth/callback" testId="dev-app-edit-uris" />
            </FormGroup>
            <FormGroup title="申請的權限" note={errors.allowed_scopes} noteTone={errors.allowed_scopes ? 'error' : undefined}>
              {SCOPES.map(({ key, detail }) => (
                <FormCheckRow key={key} label={key} detail={detail} checked={draft.scopes.includes(key)} onChange={(checked) => toggleScope(key, checked)} testId={`dev-app-edit-scope-${key}`} />
              ))}
            </FormGroup>
            <FormGroup note="應用程式類型建立後無法變更。">
              <FormRow label="類型" value={app.client_type === 'confidential' ? 'Confidential' : 'Public'} />
              <FormRow label="狀態" value={STATUS_LABELS[app.status] ?? app.status} />
            </FormGroup>
            {app.status !== 'suspended' && (
              <FormGroup>
                <FormRow label="停用應用程式" action danger onPress={() => setConfirming(true)} disabled={busy !== null} testId="dev-app-edit-suspend" />
              </FormGroup>
            )}
          </div>
        )}
      </FormSheet>
      <ConfirmModal
        open={confirming}
        title={`停用 ${app?.app_name}？`}
        message="使用這個應用的人會無法再登入，所有既有連線都會失效。這項操作無法復原。"
        confirmLabel="停用"
        busy={busy === 'suspend'}
        onConfirm={() => void suspend()}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
