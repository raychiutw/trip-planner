import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useBlocker, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { components } from '../api/schema';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useMyTrips } from '../hooks/useMyTrips';
import { typedApi, unwrap } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import {
  ACCESS_TOKEN_DEFAULT_DAYS,
  ACCESS_TOKEN_LIMIT,
  PUBLIC_MCP_URL,
  formatExpiryDate,
  museBotMcpJson,
} from '../lib/accessTokens';
import { ACCESS_SCOPES, type AccessScope } from '../lib/accessScopes';
import {
  TOKEN_STEPS,
  TOKEN_STEP_LABEL,
  audienceDefaults,
  type BotAudience,
  type ConnectMode,
  type ConnectStep,
} from '../lib/connectBot';
import { routes } from '../lib/routes';
import { ErrorCode } from '../types/api';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import TitleBarPrimaryAction from '../components/shell/TitleBarPrimaryAction';
import { FormErrorBanner } from '../components/shell/FormHeaderExtras';
import ErrorBanner from '../components/shared/ErrorBanner';
import ConfirmModal from '../components/shared/ConfirmModal';
import CheckRow, { CHECK_ROW_STYLES } from '../components/shared/CheckRow';
import { ACCESS_TOKENS_STYLES } from '../components/access-tokens/accessTokensStyles';
import {
  ExpiryFields,
  GroupWarning,
  NameField,
  ScopeFields,
  TripRangeFields,
  expiryDays,
  useCopy,
  writeScopesOf,
  type ExpiryChoice,
} from '../components/access-tokens/AccessTokenFields';

type AccessToken = components['schemas']['Account_AccessToken'];
type AccessTokenCreated = components['schemas']['Account_AccessTokenCreated'];
type TripRange = components['schemas']['Account_TripRange'];

const CONNECT_BOT_STYLES = `
.tp-bc-progress { margin: 4px 4px 16px; font-size: var(--font-size-footnote); font-weight: 600; color: var(--color-muted); }
.tp-bc-progress-bar { display: flex; gap: 6px; margin-top: 8px; }
.tp-bc-progress-bar span { flex: 1; height: 6px; border-radius: var(--radius-full); background: var(--color-tertiary); }
.tp-bc-progress-bar span.is-filled { background: var(--color-accent-fill); }
.tp-bc-h { margin: 0 4px 6px; font-size: var(--font-size-title3); font-weight: 700; }
.tp-bc-step > .tp-at-warn { margin-bottom: 12px; }
.tp-bc-step .tp-at-section { margin-top: 12px; }
.tp-bc-body { padding: 16px 20px; font-size: var(--font-size-footnote); line-height: 1.65; }
.tp-bc-body > * + * { margin-top: 10px; }
.tp-bc-body p, .tp-bc-body ol { margin-bottom: 0; }
.tp-bc-body ol { padding-left: 1.4em; }
.tp-bc-body li + li { margin-top: 4px; }
.tp-bc-body code { overflow-wrap: anywhere; }
.tp-bc-actions { display: flex; flex-wrap: wrap; gap: 8px; }
`;

const MODE_OPTIONS: { key: ConnectMode; title: string; desc: string }[] = [
  { key: 'oauth', title: '登入授權（OAuth）', desc: '在 Bot 那邊用 Tripline 帳號登入並同意權限，不用複製權杖，可隨時在「我的 Bot」撤銷。適合支援 MCP 登入授權的 AI 助理，例如 Claude、ChatGPT。' },
  { key: 'token', title: '存取權杖', desc: '建立一組存取權杖，貼進 Bot 設定的 Authorization header。適合只能填固定 header 的 Bot 或自動化工具，例如 MuseBot、群組聊天 bot、自己寫的腳本。' },
];

const AUDIENCE_OPTIONS: { key: BotAudience; title: string; desc: string }[] = [
  { key: 'group', title: '群組 bot', desc: '放在家族或朋友群組裡，群組每個人都能叫它。' },
  { key: 'self', title: '只有我自己', desc: '只有你會跟它對話。' },
];

function stepOf(state: unknown): ConnectStep | undefined {
  return (state as { connectStep?: ConnectStep } | null)?.connectStep;
}

function Progress({ step }: { step: ConnectStep }) {
  const index = (TOKEN_STEPS as readonly string[]).indexOf(step);
  if (index < 0) return null;
  return (
    <div className="tp-bc-progress" data-testid="connect-bot-progress">
      第 {index + 1} 步，共 {TOKEN_STEPS.length} 步 · {TOKEN_STEP_LABEL[TOKEN_STEPS[index]!]}
      <div className="tp-bc-progress-bar" aria-hidden="true">
        {TOKEN_STEPS.map((s, i) => <span key={s} className={i <= index ? 'is-filled' : undefined} />)}
      </div>
    </div>
  );
}

function CodeLine({ text, testId, copyKey, copyLabel, copy, label, block = false }: {
  text: string; testId: string; copyKey: string; copyLabel: string;
  copy: (key: string, text: string) => Promise<void>; label: (key: string, idle: string) => string; block?: boolean;
}) {
  return (
    <div className={`tp-at-code${block ? ' is-block' : ''}`}>
      {block ? <pre data-testid={testId}>{text}</pre> : <code data-testid={testId}>{text}</code>}
      <button type="button" className="tp-btn" onClick={() => void copy(copyKey, text)} data-testid={`${testId}-copy`}>{label(copyKey, copyLabel)}</button>
    </div>
  );
}

function OauthStep() {
  const { copy, label, failed } = useCopy();
  return (
    <div data-testid="connect-bot-oauth">
      <p className="tp-at-lead">登入授權不需要建立存取權杖。在 Bot 的設定填這個 MCP 網址：</p>
      <div className="tp-at-code">
        <code data-testid="connect-bot-mcp-url">{PUBLIC_MCP_URL}</code>
        <button type="button" className="tp-btn" onClick={() => void copy('url', PUBLIC_MCP_URL)} data-testid="connect-bot-copy-mcp-url">{label('url', '複製')}</button>
      </div>
      {failed && <p className="tp-at-error" role="alert">複製失敗，請選取上方文字手動複製。</p>}
      <section className="tp-at-section" aria-labelledby="connect-bot-oauth-steps-h" style={{ marginTop: 16 }}>
        <div className="tp-at-section-h"><h2 id="connect-bot-oauth-steps-h">接上步驟</h2></div>
        <div className="tp-bc-body">
          <ol>
            <li>在 Bot 的連接器或 MCP 設定加入上面的網址。</li>
            <li>連線時會跳出 Tripline 登入，用你的帳號登入。</li>
            <li>確認要給的存取範圍與行程範圍，按同意權限。</li>
            <li>授權完成後，它會出現在「我的 Bot」，可隨時撤銷。</li>
          </ol>
        </div>
      </section>
    </div>
  );
}

function DoneStep({ created, source }: {
  created: AccessTokenCreated;
  source: AccessToken | undefined;
}) {
  const { copy, label, failed } = useCopy();
  const [revoked, setRevoked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const header = `Authorization: Bearer ${created.token}`;

  async function revokeOld(id: string) {
    setBusy(true);
    setError(null);
    try {
      const result = unwrap(await typedApi.delete('/api/account/access-tokens/{id}', { path: { id } }));
      if (result.ok !== true || result.revokedId !== id) throw new Error('Revoke not confirmed by server');
      setRevoked(true);
      setConfirming(false);
    } catch {
      setError('撤銷失敗，請重試。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="connect-bot-done">
      <div className="tp-at-warn">
        <span className="tp-at-warn-icon" aria-hidden="true">!</span>
        <div><b>只會顯示這一次</b>離開這一頁就看不到了。遺失只能撤銷再建立一組新的。</div>
      </div>
      <span className="tp-at-label">存取權杖</span>
      <CodeLine text={created.token} testId="access-token-plaintext" copyKey="token" copyLabel="複製" copy={copy} label={label} />
      <span className="tp-at-label">在 Bot 的設定填這兩項</span>
      <CodeLine text={PUBLIC_MCP_URL} testId="access-token-config-url" copyKey="url" copyLabel="複製" copy={copy} label={label} />
      <div style={{ marginTop: 8 }}>
        <CodeLine text={header} testId="access-token-config-header" copyKey="header" copyLabel="複製" copy={copy} label={label} />
      </div>
      <span className="tp-at-label" data-testid="access-token-mcp-json-example">設定檔寫法 <span className="tp-at-pill">範例</span></span>
      <p className="tp-at-info" style={{ margin: '0 4px 8px' }}>很多 Bot 用 mcp.json 這種常見格式設定，實際欄位以你的 Bot 說明為準。</p>
      <CodeLine text={museBotMcpJson(created.token)} testId="access-token-mcp-json" copyKey="config" copyLabel="複製範例" copy={copy} label={label} block />
      <p className="tp-at-info">存取權杖只能用在公開 MCP，不能拿來呼叫 Tripline 其他 API。</p>
      {failed && <p className="tp-at-error" role="alert">複製失敗，請選取上方文字手動複製。離開這一頁就不會再顯示。</p>}

      {source && (
        <section className="tp-at-section" style={{ marginTop: 20 }} aria-labelledby="connect-bot-revoke-old-h" data-testid="connect-bot-revoke-old">
          <div className="tp-at-section-h"><h2 id="connect-bot-revoke-old-h">{revoked ? `已撤銷舊的「${source.name}」` : `要撤銷舊的「${source.name}」嗎？`}</h2></div>
          <div className="tp-bc-body">
            {revoked ? (
              <p role="status" data-testid="connect-bot-revoke-old-done">結尾 …{source.tokenHint} 的那組已經失效。</p>
            ) : (
              <>
                <p>舊的那組（結尾 …{source.tokenHint}）照原本的 {formatExpiryDate(new Date(source.expiresAt))} 到期。新的貼進 Bot 的設定、確認能用之後，就可以撤銷舊的。</p>
                <div className="tp-bc-actions">
                  <button type="button" className="tp-btn tp-btn-destructive" onClick={() => { setError(null); setConfirming(true); }} data-testid="connect-bot-revoke-old-button">撤銷舊的</button>
                </div>
              </>
            )}
          </div>
        </section>
      )}
      {source && (
        <ConfirmModal
          open={confirming}
          title={`撤銷「${source.name}」？`}
          message={`「${source.name}」（結尾 …${source.tokenHint}）會立即失去存取權，已經貼在 Bot 裡的設定會失效，無法復原。`}
          warning={error ?? undefined}
          confirmLabel="撤銷"
          cancelLabel="取消"
          busy={busy}
          onConfirm={() => void revokeOld(source.id)}
          onCancel={() => { setError(null); setConfirming(false); }}
        />
      )}
    </div>
  );
}

function ConnectFlow({ source, notFound }: { source: AccessToken | undefined; notFound: boolean }) {
  const { user } = useRequireAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { trips } = useMyTrips(user?.id);
  const recreate = source !== undefined;
  const initialStep: ConnectStep = recreate ? 'audience' : 'mode';
  const step = stepOf(location.state) ?? initialStep;

  const [mode, setMode] = useState<ConnectMode | null>(null);
  const [audience, setAudience] = useState<BotAudience | null>(null);
  const [scopes, setScopes] = useState<AccessScope[]>(() => (source ? [...source.scopes] : []));
  const [tripRange, setTripRange] = useState<TripRange>(() => (source
    ? (source.tripRange.kind === 'all' ? { kind: 'all' } : { kind: 'selected', tripIds: [...source.tripRange.tripIds] })
    : { kind: 'all' }));
  const [name, setName] = useState(source?.name ?? '');
  const [expiry, setExpiry] = useState<ExpiryChoice>({ days: ACCESS_TOKEN_DEFAULT_DAYS, customDate: null });
  const [created, setCreated] = useState<AccessTokenCreated | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const allowLeave = useRef(false);
  const createdAtKey = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const tokenFlow = recreate || mode === 'token';
  const tripsValid = tripRange.kind === 'all' || tripRange.tripIds.length > 0;
  const trimmedName = name.trim();
  const dirty = !created && (recreate || audience !== null || trimmedName !== '');

  const reachable: Record<ConnectStep, boolean> = {
    mode: !recreate,
    oauth: mode === 'oauth',
    audience: tokenFlow,
    scopes: tokenFlow && audience !== null,
    trips: tokenFlow && audience !== null && scopes.length > 0,
    details: tokenFlow && audience !== null && scopes.length > 0 && tripsValid,
    done: created !== null,
  };

  useEffect(() => {
    if (created && step !== 'done') {
      if (location.key === createdAtKey.current) return;
      allowLeave.current = true;
      navigate(routes.bot(), { replace: true });
    } else if (!reachable[step]) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }
  });

  useEffect(() => {
    headingRef.current?.focus();
    window.scrollTo(0, 0);
  }, [step]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (allowLeave.current) return false;
    if (created) return nextLocation.pathname !== currentLocation.pathname || stepOf(nextLocation.state) !== 'done';
    return dirty && nextLocation.pathname !== currentLocation.pathname;
  });
  useEffect(() => {
    if (blocker.state === 'blocked') setLeaveOpen(true);
  }, [blocker.state]);

  useEffect(() => {
    if (!dirty && !created) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, created]);

  const goStep = (next: ConnectStep, replace = false) => {
    setError(null);
    navigate(`${location.pathname}${location.search}`, { state: { connectStep: next }, replace });
  };
  const goBack = () => {
    if (step === initialStep) navigate(routes.bot());
    else navigate(-1);
  };
  const finish = () => {
    allowLeave.current = true;
    navigate(routes.bot());
  };

  function chooseAudience(a: BotAudience) {
    if (a === audience) return;
    setAudience(a);
    if (!recreate) {
      const d = audienceDefaults(a);
      setScopes(d.scopes);
      setTripRange(d.tripRange);
    }
  }

  async function submit() {
    if (busy || !reachable.details || trimmedName === '') return;
    setBusy(true);
    setError(null);
    try {
      const body = { name: trimmedName, scopes: ACCESS_SCOPES.filter((k) => scopes.includes(k)), tripRange, expiresInDays: expiryDays(expiry) };
      const result = unwrap(await typedApi.post('/api/account/access-tokens', { body })) as AccessTokenCreated;
      createdAtKey.current = location.key;
      setCreated(result);
      setBusy(false);
      goStep('done', true);
    } catch (err) {
      setError(err instanceof ApiError && err.code === ErrorCode.ACCESS_TOKEN_LIMIT_REACHED
        ? `最多同時有 ${ACCESS_TOKEN_LIMIT} 組存取權杖，請先到「我的 Bot」撤銷不用的再建立。`
        : '無法建立存取權杖，請稍後再試。');
      setBusy(false);
    }
  }

  const next: Partial<Record<ConnectStep, () => void>> = {
    mode: () => { if (mode) goStep(mode === 'token' ? 'audience' : 'oauth'); },
    audience: () => goStep('scopes'),
    scopes: () => goStep('trips'),
    trips: () => goStep('details'),
  };
  const nextEnabled: Partial<Record<ConnectStep, boolean>> = {
    mode: mode !== null,
    audience: reachable.scopes,
    scopes: reachable.trips,
    trips: reachable.details,
  };

  let action: ReactNode;
  if (step === 'oauth' || step === 'done') {
    action = <TitleBarPrimaryAction label="完成" onClick={finish} testId="connect-bot-finish" />;
  } else if (step === 'details') {
    action = <TitleBarPrimaryAction label="建立" icon="plus" busyLabel="建立中…" busy={busy} disabled={trimmedName === ''} onClick={() => void submit()} testId="connect-bot-create" />;
  } else {
    action = <TitleBarPrimaryAction label="下一步" icon="chevron-right" disabled={!nextEnabled[step]} onClick={() => next[step]?.()} testId="connect-bot-next" />;
  }

  const heading: Record<ConnectStep, string> = {
    mode: '選擇連線方式',
    oauth: '用登入授權接上 Bot',
    audience: '誰會使用這個 Bot？',
    scopes: '要讓它做哪些事？',
    trips: '要開放哪些行程？',
    details: '名稱與到期日',
    done: created ? `已建立「${created.accessToken.name}」` : '',
  };

  const groupWarning = audience === 'group' ? <GroupWarning writeScopes={writeScopesOf(scopes)} /> : null;

  const main = (
    <div className="tp-at-shell" data-testid="connect-bot-page" data-step={step}>
      <TitleBar
        title={recreate ? '重新建立存取權杖' : '接上新的 Bot'}
        back={step === 'done' ? undefined : goBack}
        backDisabled={busy}
        actions={action}
      />
      {error && <FormErrorBanner message={error} testId="connect-bot-error" />}
      <form className="tp-at-inner is-form tp-bc-step" onSubmit={(e: FormEvent) => { e.preventDefault(); if (step === 'details') void submit(); else if (nextEnabled[step]) next[step]?.(); }} noValidate>
        {notFound && step === 'mode' && <ErrorBanner message="找不到要重新建立的存取權杖，可能已經撤銷或到期。可以接上一個新的 Bot。" testId="connect-bot-source-missing" />}
        <Progress step={step} />
        <h2 className="tp-bc-h" ref={headingRef} tabIndex={-1} id="connect-bot-step-h">{heading[step]}</h2>

        {step === 'mode' && (
          <>
            <p className="tp-at-lead">Bot 有兩種連線方式，看你的 Bot 支援哪一種。</p>
            <div className="tp-at-section" role="radiogroup" aria-labelledby="connect-bot-step-h">
              {MODE_OPTIONS.map((o) => (
                <CheckRow key={o.key} type="radio" name="connect-bot-mode" checked={mode === o.key} onChange={() => setMode(o.key)} title={o.title} desc={o.desc} inputTestId={`connect-bot-mode-${o.key}`} />
              ))}
            </div>
          </>
        )}

        {step === 'oauth' && <OauthStep />}

        {step === 'audience' && (
          <>
            <p className="tp-at-lead">會建立一組存取權杖，貼進 Bot 的設定後，它就能以你的身分存取行程。依你的選擇先帶好建議的設定，接下來幾步都可以改。</p>
            {recreate && (
              <p className="tp-at-from" role="note" data-testid="access-token-recreate-note">
                已帶入「{source.name}」的設定，可以先調整再建立。建立後會拿到一組新的存取權杖，要貼回 Bot 的設定取代舊的；舊的那組照原本的 {formatExpiryDate(new Date(source.expiresAt))} 到期，建立後可以選擇撤銷。
              </p>
            )}
            <div className="tp-at-section" role="radiogroup" aria-labelledby="connect-bot-step-h">
              {AUDIENCE_OPTIONS.map((o) => (
                <CheckRow key={o.key} type="radio" name="connect-bot-audience" checked={audience === o.key} onChange={() => chooseAudience(o.key)} title={o.title} desc={o.desc} inputTestId={`connect-bot-audience-${o.key}`} />
              ))}
            </div>
            {groupWarning}
          </>
        )}

        {step === 'scopes' && (
          <>
            {groupWarning}
            <ScopeFields scopes={scopes} labelledBy="connect-bot-step-h"
              onToggle={(k) => setScopes((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))} />
            {scopes.length === 0 && <p className="tp-at-info">至少要勾一項。</p>}
          </>
        )}

        {step === 'trips' && (
          <>
            {audience === 'group' && <p className="tp-at-lead">給群組 bot 用時，建議只開放要給群組看的行程。</p>}
            <TripRangeFields tripRange={tripRange} trips={trips} onChange={setTripRange} labelledBy="connect-bot-step-h" />
          </>
        )}

        {step === 'details' && (
          <>
            <NameField value={name} onChange={setName} />
            <ExpiryFields value={expiry} onChange={setExpiry} />
            <button type="submit" hidden tabIndex={-1} />
          </>
        )}

        {step === 'done' && created && <DoneStep created={created} source={source} />}
      </form>
    </div>
  );

  return (
    <>
      <style>{ACCESS_TOKENS_STYLES + CHECK_ROW_STYLES + CONNECT_BOT_STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={true} />} />
      <ConfirmModal
        open={leaveOpen}
        title={created ? '離開這一頁？' : '放棄這次設定？'}
        message={created ? '存取權杖只會顯示這一次，離開後就看不到了。請先確認已經複製。' : '已經填的內容不會保存，之後要從頭開始。'}
        confirmLabel={created ? '離開' : '放棄'}
        cancelLabel={created ? '留在這裡' : '繼續設定'}
        onConfirm={() => {
          setLeaveOpen(false);
          if (blocker.state === 'blocked') {
            allowLeave.current = true;
            blocker.proceed();
          }
        }}
        onCancel={() => {
          setLeaveOpen(false);
          if (blocker.state === 'blocked') blocker.reset();
        }}
      />
    </>
  );
}

export default function ConnectBotPage() {
  const { user } = useRequireAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  const [tokens, setTokens] = useState<AccessToken[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  const userId = user?.id;
  useEffect(() => {
    if (!userId || !from) return;
    let alive = true;
    (async () => {
      try {
        const json = unwrap(await typedApi.get('/api/account/access-tokens'));
        if (alive) setTokens(json.accessTokens);
      } catch {
        if (alive) setLoadError(true);
      }
    })();
    return () => { alive = false; };
  }, [userId, from]);

  if (!user) return null;

  if (from && tokens === null && !loadError) {
    return (
      <>
        <style>{ACCESS_TOKENS_STYLES}</style>
        <AppShell sidebar={<DesktopSidebarConnected />} main={(
          <div className="tp-at-shell" data-testid="connect-bot-page">
            <TitleBar title="重新建立存取權杖" back={() => navigate(routes.bot())} />
            <div className="tp-at-loading">載入中…</div>
          </div>
        )} bottomNav={<GlobalBottomNav authed={true} />} />
      </>
    );
  }

  const source = from ? tokens?.find((t) => t.id === from) : undefined;
  return <ConnectFlow key={source?.id ?? 'new'} source={source} notFound={Boolean(from) && !source} />;
}
