/**
 * ShareLinksPage — 分享連結 `/trip/:tripId/share`（#1922）：720 以上在右欄，手機整頁。
 * 清單、填表與完成三步共用同一個網址；連結網址只在建立或重新產生後顯示一次（伺服器只存雜湊）。
 */
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext as DataRouterContext, useParams, type Blocker } from 'react-router-dom';
import OperationShell from '../components/shell/OperationShell';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import FormTitleBar from '../components/form/FormTitleBar';
import DiscardPrompt from '../components/form/DiscardPrompt';
import { BackGuard } from '../components/form/FormSheet';
import { FormCheckRow, FormChoiceRow, FormDateRow, FormGroup, FormRow, FormSwitchRow, FormTextRow } from '../components/form/FormRows';
import { FormErrorBanner } from '../components/shell/FormHeaderExtras';
import { RailRowMenu, type RailMenuItem } from '../components/trip/RailRowMenu';
import { RAIL_MENU_STYLES } from '../components/trip/TimelineRail.styles';
import ConfirmModal from '../components/shared/ConfirmModal';
import PageErrorState from '../components/shared/PageErrorState';
import ErrorBanner from '../components/shared/ErrorBanner';
import Icon from '../components/shared/Icon';
import ToastContainer, { showToast } from '../components/shared/Toast';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useNavigateBack } from '../hooks/useNavigateBack';
import { useSheetStack } from '../contexts/SheetStackContext';
import { ApiError } from '../lib/errors';
import { routes } from '../lib/routes';
import { parseUtcDate } from '../lib/parseUtcDate';
import type { NoteSection } from '../lib/noteMutations';
import { NOTE_SECTIONS } from '../lib/noteForms';
import { shareQrDataUrl } from '../lib/shareQr';
import { createShare, deleteShare, listShares, revokeShare, rotateShare, updateShare, type ShareLinkRow } from '../lib/shareApi';

type SectionKey = NoteSection;
const SECTIONS = NOTE_SECTIONS.map(({ key, title }) => [key, title] as const);

const DAY_MS = 86_400_000;
const EXPIRIES = [
  { key: '24h', label: '24 小時', ms: DAY_MS },
  { key: '7d', label: '7 天', ms: 7 * DAY_MS },
  { key: '30d', label: '30 天', ms: 30 * DAY_MS },
  { key: 'never', label: '永久', ms: null },
  { key: 'custom', label: '自訂', ms: null },
] as const;
type ExpiryKey = (typeof EXPIRIES)[number]['key'];

/** 伺服器只收一年內的到期時間，超過會變成永久。 */
const MAX_EXPIRY_DAYS = 364;

const SCOPED_STYLES = `
.tp-share-shell { min-height: 100%; background: var(--color-background); }
.tp-share-body { max-width: 640px; margin: 0 auto; padding: 12px 16px calc(24px + var(--nav-overlay-h, 0px) + var(--kb-inset, 0px)); outline: none; }
.tp-share-done { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 24px 0 22px; text-align: center; }
.tp-share-done-icon { display: grid; place-items: center; width: 64px; height: 64px; margin-bottom: 8px; border-radius: 20px; background: var(--color-accent-bg); color: var(--color-accent-text); }
.tp-share-done-icon .svg-icon { width: 28px; height: 28px; }
.tp-share-done h3 { margin: 0; font-size: var(--font-size-title2); font-weight: 700; }
.tp-share-done p { margin: 0; color: var(--color-muted); font-size: var(--font-size-callout); }
.tp-share-url { flex: 1; min-width: 0; min-height: 44px; border: 0; background: transparent; color: var(--color-foreground); font: inherit; font-size: var(--font-size-body); text-overflow: ellipsis; }
.tp-share-action-error { margin-bottom: 16px; }
.tp-share-actions { display: grid; gap: 10px; }
.tp-share-qr { display: grid; place-items: center; margin-top: 18px; }
.tp-share-qr img { width: 220px; height: 220px; border-radius: var(--radius-grouped); }
${RAIL_MENU_STYLES}`;

type View =
  | { step: 'list' }
  | { step: 'form'; share?: ShareLinkRow }
  | { step: 'done'; url: string; title: string };

type ActionKind = 'rotate' | 'revoke' | 'delete';
const ACTIONS: Record<ActionKind, { verb: string; message: string; done: string; failed: string; run: (tripId: string, id: number) => Promise<unknown> }> = {
  rotate: { verb: '重新產生', message: '重新產生後，舊連結會立即失效，已拿到舊連結的人將無法再開啟。', done: '已重新產生分享連結', failed: '重新產生失敗，舊連結仍有效', run: rotateShare },
  revoke: { verb: '撤銷', message: '這個分享連結將立即失效，且無法復原。', done: '已撤銷分享連結', failed: '撤銷失敗，原連結已保留', run: revokeShare },
  delete: { verb: '刪除', message: '這個分享連結與瀏覽統計會永久刪除，且無法復原。', done: '已刪除分享連結', failed: '刪除失敗，原連結已保留', run: deleteShare },
};

interface LinkAction { kind: ActionKind; share: ShareLinkRow }

const nameOf = (share: ShareLinkRow) => share.label || '無標籤連結';
const monthDay = (date: Date) => `${date.getMonth() + 1}/${date.getDate()}`;

function sectionsOf(value: ShareLinkRow['visibleSections']): SectionKey[] {
  let list: unknown = value;
  if (typeof value === 'string') {
    try { list = JSON.parse(value); } catch { return []; }
  }
  return Array.isArray(list) ? SECTIONS.map(([key]) => key).filter((key) => list.includes(key)) : [];
}

function localIso(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function describe(share: ShareLinkRow): string {
  if (share.revokedAt) {
    const at = parseUtcDate(share.revokedAt);
    return at ? `${monthDay(at)} 撤銷` : '已撤銷';
  }
  const shown = sectionsOf(share.visibleSections);
  const labels = SECTIONS.filter(([key]) => shown.includes(key)).map(([, label]) => label);
  return [
    labels.length ? `可看時間軸、${labels.join('、')}` : '只看時間軸',
    share.expiresAt == null ? '不會到期' : `${monthDay(new Date(share.expiresAt))} 到期`,
    ...(share.anonymous ? ['匿名'] : []),
  ].join(' · ');
}

interface Draft {
  label: string;
  sections: SectionKey[];
  expiry: ExpiryKey;
  date: string;
  anonymous: boolean;
}

const draftOf = (share?: ShareLinkRow): Draft => ({
  label: share?.label ?? '',
  sections: share ? sectionsOf(share.visibleSections) : [],
  expiry: share?.expiresAt != null ? 'custom' : 'never',
  date: share?.expiresAt != null ? localIso(share.expiresAt) : '',
  anonymous: share?.anonymous === 1,
});

function expiresAtOf(draft: Draft, share?: ShareLinkRow): number | null {
  if (draft.expiry === 'custom') {
    if (share?.expiresAt != null && localIso(share.expiresAt) === draft.date) return share.expiresAt;
    return Date.parse(`${draft.date}T23:59:59`);
  }
  const ms = EXPIRIES.find((e) => e.key === draft.expiry)?.ms;
  return ms ? Date.now() + ms : null;
}

function ShareForm({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  return (
    <>
      <FormGroup>
        <FormTextRow label="名稱" placeholder="名稱，例如 給爸媽（選填）" maxLength={80} autoComplete="off" value={draft.label} onChange={(label) => set({ label })} testId="share-label" />
      </FormGroup>
      <FormGroup title="公開區塊">
        <FormRow label="時間軸" value="一定會公開" />
        {SECTIONS.map(([key, label]) => (
          <FormCheckRow
            key={key}
            label={label}
            checked={draft.sections.includes(key)}
            onChange={(on) => set({ sections: SECTIONS.map(([k]) => k).filter((k) => (k === key ? on : draft.sections.includes(k))) })}
            testId={`share-section-${key}`}
          />
        ))}
      </FormGroup>
      <FormGroup title="有效期限" note={draft.expiry === 'custom' && !draft.date ? '請選擇到期日' : undefined}>
        {EXPIRIES.map(({ key, label }) => (
          <FormChoiceRow key={key} name="share-expiry" label={label} checked={draft.expiry === key} onSelect={() => set({ expiry: key })} testId={`share-expiry-${key}`} />
        ))}
        {draft.expiry === 'custom' && (
          <FormDateRow label="到期日" value={draft.date} min={localIso(Date.now())} max={localIso(Date.now() + MAX_EXPIRY_DAYS * DAY_MS)} onChange={(date) => set({ date })} testId="share-expiry-date" />
        )}
      </FormGroup>
      <FormGroup note="不顯示你的名字，對方只會看到「有人分享了一份行程給你」">
        <FormSwitchRow label="匿名分享" checked={draft.anonymous} onChange={(anonymous) => set({ anonymous })} testId="share-anon" />
      </FormGroup>
    </>
  );
}

function ShareDone({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  const [qrFailed, setQrFailed] = useState(false);
  const [qrAttempt, setQrAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setQrFailed(false);
    shareQrDataUrl(url).then((data) => { if (alive) setQr(data); }, () => { if (alive) setQrFailed(true); });
    return () => { alive = false; };
  }, [url, qrAttempt]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showToast('已複製連結', 'success');
    } catch {
      showToast('無法複製，請選取網址自行複製', 'error');
    }
  };
  const share = () => {
    navigator.share({ title: '行程分享', url }).catch((e: unknown) => {
      if ((e as { name?: string } | null)?.name !== 'AbortError') showToast('分享失敗，請改用複製連結', 'error');
    });
  };

  return (
    <div data-testid="share-new-link">
      <div className="tp-share-done">
        <span className="tp-share-done-icon" aria-hidden="true"><Icon name="link" /></span>
        <h3>{title}</h3>
        <p>連結只顯示這一次，請先複製。</p>
      </div>
      <FormGroup>
        <div className="tp-form-line">
          <input className="tp-share-url" readOnly aria-label="分享連結網址" value={url} onFocus={(e) => e.currentTarget.select()} data-testid="share-url" />
          <button type="button" className="tp-btn tp-btn-inline" onClick={() => void copy()} data-testid="share-copy-url">{copied ? '已複製' : '複製'}</button>
        </div>
      </FormGroup>
      <div className="tp-share-actions">
        {'share' in navigator && (
          <button type="button" className="tp-btn tp-btn-primary tp-btn-block" onClick={share} data-testid="share-native"><Icon name="share" /> 分享</button>
        )}
        {qrFailed
          ? <ErrorBanner message="QR code 產生失敗，連結仍可使用。" testId="share-qr-error" action={{ label: '重試', onClick: () => setQrAttempt((n) => n + 1) }} />
          : <button type="button" className="tp-btn tp-btn-block" onClick={() => setShowQr((v) => !v)} aria-expanded={showQr} disabled={!qr} data-testid="share-qr-toggle">{showQr ? '隱藏 QR code' : '顯示 QR code'}</button>}
      </div>
      {showQr && qr && <div className="tp-share-qr"><img src={qr} alt="分享連結 QR code" data-testid="share-qr-img" /></div>}
    </div>
  );
}

type ListState = { status: 'loading' | 'failed' | 'forbidden' } | { status: 'ready'; links: ShareLinkRow[] };

function ShareLinks({ tripId }: { tripId: string }) {
  const back = useNavigateBack(routes.tripsSelected(tripId));
  const { inStack } = useSheetStack();
  const hasDataRouter = useContext(DataRouterContext) !== null;
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [view, setView] = useState<View>({ step: 'list' });
  const [draft, setDraft] = useState<Draft>(draftOf);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<LinkAction | null>(null);
  const [failedAction, setFailedAction] = useState<LinkAction | null>(null);
  const [leaving, setLeaving] = useState<{ go: () => void; stay?: () => void } | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);
  const poppedRef = useRef(false);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    let next: ListState;
    try {
      next = { status: 'ready', links: await listShares(tripId) };
    } catch (e) {
      next = { status: e instanceof ApiError && e.status === 403 ? 'forbidden' : 'failed' };
    }
    if (request === requestRef.current) setList(next);
  }, [tripId]);
  useEffect(() => {
    void load();
    const request = requestRef;
    return () => { request.current++; };
  }, [load]);

  const { step } = view;
  const editing = view.step === 'form' ? view.share : undefined;
  const initial = useMemo(() => draftOf(editing), [editing]);
  const dirty = step === 'form' && JSON.stringify(draft) !== JSON.stringify(initial);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const shownStep = useRef(step);
  useLayoutEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    const body = bodyRef.current;
    for (let el = body?.parentElement; el; el = el.parentElement) el.scrollTop = 0;
    body?.focus({ preventScroll: true });
  }, [step]);

  const openForm = (share?: ShareLinkRow) => {
    setDraft(draftOf(share));
    setError(null);
    setFailedAction(null);
    setView({ step: 'form', share });
  };
  const toList = useCallback(() => {
    setLeaving(null);
    setView({ step: 'list' });
    void load();
  }, [load]);
  const leave = useCallback((go: () => void, stay?: () => void) => {
    if (busy) stay?.();
    else if (dirty) setLeaving({ go, stay });
    else go();
  }, [busy, dirty]);
  const stay = useCallback(() => {
    leaving?.stay?.();
    setLeaving(null);
  }, [leaving]);
  const onLeave = useCallback(() => leave(toList), [leave, toList]);
  const onBlocked = (blocker: Blocker) => {
    if (poppedRef.current) { blocker.reset?.(); onLeave(); }
    else leave(() => blocker.proceed?.(), () => blocker.reset?.());
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    const opts = { label: draft.label.trim(), visibleSections: draft.sections, expiresAt: expiresAtOf(draft, editing), anonymous: draft.anonymous };
    try {
      if (editing) {
        await updateShare(tripId, editing.id, opts);
        toList();
      } else {
        const created = await createShare(tripId, opts);
        setView({ step: 'done', url: `${window.location.origin}${created.url}`, title: '連結已建立' });
      }
    } catch {
      setError('儲存失敗，輸入內容已保留，請重試。');
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (action: LinkAction) => {
    const { kind, share } = action;
    setBusy(true);
    setFailedAction(null);
    try {
      const result = await ACTIONS[kind].run(tripId, share.id);
      showToast(ACTIONS[kind].done, 'success');
      if (kind === 'rotate') setView({ step: 'done', url: `${window.location.origin}${(result as { url: string }).url}`, title: '連結已重新產生' });
      else void load();
    } catch {
      setFailedAction(action);
    } finally {
      setBusy(false);
      setTarget(null);
    }
  };

  const menuFor = (share: ShareLinkRow, active: boolean): RailMenuItem[] => {
    const ask = (kind: ActionKind): RailMenuItem => ({ kind: 'item', label: ACTIONS[kind].verb, danger: kind !== 'rotate', onSelect: () => setTarget({ kind, share }), testid: `share-${kind}-${share.id}` });
    if (!active) return [ask('delete')];
    return [
      { kind: 'item', label: '編輯', onSelect: () => openForm(share), testid: `share-edit-${share.id}` },
      ask('rotate'),
      { kind: 'sep' },
      ask('revoke'),
      ask('delete'),
    ];
  };

  const links = list.status === 'ready' ? list.links : [];
  const expired = (share: ShareLinkRow) => share.expiresAt != null && share.expiresAt < Date.now();
  const groups = [
    { title: '使用中', active: true, links: links.filter((l) => !l.revokedAt && !expired(l)) },
    { title: '已過期', active: false, links: links.filter((l) => !l.revokedAt && expired(l)) },
    { title: '已撤銷', active: false, links: links.filter((l) => l.revokedAt) },
  ];

  const header = view.step === 'form' ? (
    <FormTitleBar
      title={editing ? '編輯分享連結' : '建立分享連結'}
      leading={{ kind: 'cancel', label: '取消', onPress: onLeave, disabled: busy }}
      confirm={{ label: editing ? '儲存' : '建立', onPress: () => void submit(), disabled: draft.expiry === 'custom' && !draft.date, busy, testId: 'share-submit' }}
    >
      {leaving && <DiscardPrompt onStay={stay} onDiscard={() => { setLeaving(null); leaving.go(); }} testId="share-discard" />}
    </FormTitleBar>
  ) : view.step === 'done' ? (
    <FormTitleBar title={view.title} confirm={{ label: '完成', onPress: toList, testId: 'share-done' }} />
  ) : undefined;

  return (
    <OperationShell
      shellClassName="tp-share-shell"
      scopedStyles={SCOPED_STYLES}
      testId="share-links-page"
      title="分享連結"
      back={back}
      header={header}
      onLeave={step === 'list' ? undefined : onLeave}
      bottomNav={step === 'list' ? <GlobalBottomNav authed /> : undefined}
      primaryAction={(list.status === 'ready' || list.status === 'loading') && (
        <button type="button" className="tp-form-bar-btn tp-btn tp-btn-circle" aria-label="建立分享連結" title="建立分享連結" onClick={() => openForm()} data-testid="share-create"><Icon name="plus" /></button>
      )}
    >
      {hasDataRouter && step !== 'list' && (
        <BackGuard
          shouldBlock={({ historyAction }) => {
            poppedRef.current = historyAction === 'POP';
            return poppedRef.current || dirty || busy;
          }}
          onBack={onBlocked}
        />
      )}
      {!inStack && <ToastContainer />}
      {error && <FormErrorBanner message={error} testId="share-error" />}
      <div className="tp-share-body" ref={bodyRef} tabIndex={-1}>
        {view.step === 'form' && <ShareForm draft={draft} onChange={setDraft} />}
        {view.step === 'done' && <ShareDone url={view.url} title={view.title} />}
        {step === 'list' && (
          <>
            {failedAction && (
              <ErrorBanner className="tp-share-action-error" message={`「${nameOf(failedAction.share)}」${ACTIONS[failedAction.kind].failed}`} testId="share-action-error"
                action={{ label: '重試', onClick: () => void runAction(failedAction), disabled: busy }} />
            )}
            {list.status === 'loading' && <p className="tp-form-status" role="status">載入中…</p>}
            {list.status === 'failed' && (
              <PageErrorState title="無法載入分享連結" message="載入分享連結失敗，請稍後再試" onRetry={() => { setList({ status: 'loading' }); void load(); }} testId="share-links-error" />
            )}
            {list.status === 'forbidden' && <p className="tp-form-status">只有可編輯此行程的人能管理分享連結。</p>}
            {list.status === 'ready' && groups[0]!.links.length === 0 && <p className="tp-form-status">目前沒有使用中的分享連結。</p>}
            {groups.filter((g) => g.links.length > 0).map((group) => (
              <FormGroup key={group.title} title={group.title}>
                {group.links.map((share) => (
                  <FormRow
                    key={share.id}
                    testId={`share-row-${share.id}`}
                    label={nameOf(share)}
                    detail={<>{describe(share)}{share.viewCount > 0 && <><br />已被檢視 {share.viewCount} 次</>}</>}
                    accessory={<RailRowMenu menuId={`share-menu-${share.id}`} label={nameOf(share)} items={menuFor(share, group.active)} triggerClassName="tp-form-line-menu" testid={`share-menu-trigger-${share.id}`} />}
                  />
                ))}
              </FormGroup>
            ))}
          </>
        )}
      </div>
      <ConfirmModal
        open={!!target}
        title={target ? `${ACTIONS[target.kind].verb}「${nameOf(target.share)}」？` : ''}
        message={target ? ACTIONS[target.kind].message : ''}
        confirmLabel={target ? ACTIONS[target.kind].verb : ''}
        busy={busy}
        onConfirm={() => target && void runAction(target)}
        onCancel={() => setTarget(null)}
      />
    </OperationShell>
  );
}

export default function ShareLinksPage() {
  const { user } = useRequireAuth();
  const { tripId } = useParams<{ tripId: string }>();
  if (!user || !tripId) return null;
  return <ShareLinks key={tripId} tripId={tripId} />;
}
