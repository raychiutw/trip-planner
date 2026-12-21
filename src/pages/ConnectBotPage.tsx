import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useBlocker, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { components } from '../api/schema';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useMyTrips } from '../hooks/useMyTrips';
import { fetchAccessTokens, revokeMyBot } from '../hooks/useMyBots';
import { typedApi, unwrap } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import {
  ACCESS_TOKEN_DEFAULT_DAYS,
  ACCESS_TOKEN_LIMIT,
  DEFAULT_ACCESS_SCOPES,
  PUBLIC_MCP_URL,
  formatExpiryDate,
} from '../lib/accessTokens';
import { ACCESS_SCOPES, type AccessScope, type TripRange } from '../lib/accessScopes';
import {
  BOT_TEXT,
  PASTE_REMINDER,
  TOKEN_STEPS,
  TOKEN_STEP_LABEL,
  type ConnectMode,
  type ConnectStep,
} from '../lib/connectBot';
import { toTokenBot, type TokenBot } from '../lib/myBots';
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
import Icon from '../components/shared/Icon';
import CheckRow, { CHECK_ROW_STYLES } from '../components/shared/CheckRow';
import { ACCESS_TOKENS_STYLES } from '../components/access-tokens/accessTokensStyles';
import {
  ExpiryFields,
  NameField,
  ScopeFields,
  TripRangeFields,
  expiryDays,
  type ExpiryChoice,
} from '../components/access-tokens/AccessTokenFields';

type AccessTokenCreated = components['schemas']['Account_AccessTokenCreated'];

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
.tp-bc-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.tp-bc-step .tp-bc-revoke-old { margin-top: 28px; text-align: left; }
.tp-bc-focus { max-width: 480px; margin: 0 auto; padding: 24px 0 140px; display: flex; flex-direction: column; text-align: center; }
@media (min-width: 761px) { .tp-bc-focus { padding-top: 56px; max-width: 560px; } }
.tp-bc-icon { align-self: center; width: 64px; height: 64px; border-radius: 50%; background: var(--color-accent-subtle); color: var(--color-accent-fill); display: grid; place-items: center; margin-bottom: 16px; }
.tp-bc-icon .svg-icon, .tp-bc-icon svg { width: 32px; height: 32px; }
.tp-bc-title { margin: 0; font-size: var(--font-size-title2); font-weight: 800; color: var(--color-foreground); }
.tp-bc-sub { margin: 8px 0 24px; font-size: var(--font-size-callout); color: var(--color-muted); line-height: 1.55; }
.tp-bc-cap-label { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0 0 8px; font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-muted); }
.tp-bc-cap-label.is-later { margin-top: 28px; }
.tp-bc-cap { display: flex; align-items: center; justify-content: center; min-height: 56px; padding: 14px 24px; border-radius: var(--radius-full); background: var(--color-tertiary); color: var(--color-foreground); font-family: 'SF Mono', ui-monospace, monospace; font-size: var(--font-size-footnote); box-sizing: border-box; }
.tp-bc-cap code { min-width: 0; word-break: break-all; text-wrap: balance; line-height: 1.5; user-select: all; }
.tp-bc-cap code span { white-space: nowrap; }
.tp-bc-once { display: inline-flex; align-items: center; font-size: var(--font-size-caption2); font-weight: 700; padding: 2px 8px; border-radius: var(--radius-full); background: var(--color-warning-bg); color: var(--color-foreground); }
.tp-bc-note { display: flex; gap: 8px; align-items: flex-start; margin: 12px 4px 0; font-size: var(--font-size-footnote); line-height: 1.55; color: var(--color-foreground); text-align: left; }
.tp-bc-note::before { content: '!'; flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warning); color: var(--color-background); font-weight: 800; font-size: 0.6875rem; margin-top: 1px; }
.tp-bc-buttons { display: flex; flex-direction: column; gap: 12px; margin-top: 16px; }
.tp-bc-buttons.is-loose { margin-top: 28px; }
.tp-bc-buttons .tp-btn { width: 100%; min-height: 52px; font-size: var(--font-size-callout); }
.tp-bc-soft { background: var(--color-tertiary); border-color: transparent; color: var(--color-accent-fill); }
.tp-bc-hint { margin: 0 8px; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; }
.tp-bc-toast { position: fixed; left: 50%; bottom: calc(env(safe-area-inset-bottom, 0px) + 112px); transform: translateX(-50%); z-index: 9500; background: var(--color-foreground); color: var(--color-background); padding: 10px 18px; border-radius: var(--radius-full); font-size: var(--font-size-footnote); font-weight: 600; box-shadow: var(--shadow-lg); max-width: calc(100vw - 32px); text-align: center; }
.tp-bc-toast:empty { display: none; }
@media (min-width: 761px) { .tp-bc-toast { bottom: 32px; } }
`;

const MODE_OPTIONS: { key: ConnectMode; title: string; desc: string }[] = [
  { key: 'oauth', title: '用 Tripline 帳號登入', desc: '在 Bot 那邊登入 Tripline 帳號並同意權限，不用複製存取權杖。' },
  { key: 'token', title: '用存取權杖', desc: '建立一組存取權杖，填進 Bot 的連線設定。' },
];

type CopyTarget = 'url' | 'token' | 'forBot';

const COPIED: Record<CopyTarget, string> = {
  url: '已複製網址',
  token: '已複製存取權杖',
  forBot: '已複製給 Bot 的連線說明',
};

const FOR_BOT_HINT = '複製一段連線說明貼給 Bot，它就知道怎麼接上 Tripline。';

const UNBROKEN_TAIL_LENGTH = 4;

const STEP_TITLE: Partial<Record<ConnectStep, string>> = {
  oauth: '用 Tripline 帳號登入',
  done: '存取權杖已建立',
};

function pageTitle(step: ConnectStep, recreate: boolean): string {
  return STEP_TITLE[step] ?? (recreate ? '重新建立存取權杖' : '接上新的 Bot');
}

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

function useCopier() {
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(t);
  }, [toast]);
  async function copy(target: CopyTarget, text: string) {
    let message: string;
    try {
      await navigator.clipboard.writeText(text);
      message = COPIED[target];
    } catch {
      message = '複製失敗，請選取文字手動複製。';
    }
    setToast((p) => ({ text: message, n: (p?.n ?? 0) + 1 }));
  }
  const node = <div className="tp-bc-toast" role="status" data-testid="connect-bot-toast">{toast?.text}</div>;
  return { copy, node };
}
type Copier = ReturnType<typeof useCopier>;

function CopyButton({ copier, target, text, label, soft = false }: { copier: Copier; target: CopyTarget; text: string; label: string; soft?: boolean }) {
  return (
    <button type="button" className={soft ? 'tp-btn tp-bc-soft' : 'tp-btn tp-btn-primary'} onClick={() => void copier.copy(target, text)} data-testid={`connect-bot-copy-${target}`}>
      {label}
    </button>
  );
}

function Unbroken({ text, testId }: { text: string; testId: string }) {
  return <code data-testid={testId}>{text.slice(0, -UNBROKEN_TAIL_LENGTH)}<span>{text.slice(-UNBROKEN_TAIL_LENGTH)}</span></code>;
}

function Hero({ title, sub, headingRef }: { title: string; sub: string; headingRef: RefObject<HTMLHeadingElement | null> }) {
  return (
    <>
      <span className="tp-bc-icon" aria-hidden="true"><Icon name="nav-bot" /></span>
      <h2 className="tp-bc-title" ref={headingRef} tabIndex={-1}>{title}</h2>
      <p className="tp-bc-sub">{sub}</p>
    </>
  );
}

function UrlCopy({ copier }: { copier: Copier }) {
  return (
    <>
      <div className="tp-bc-cap"><Unbroken text={PUBLIC_MCP_URL} testId="connect-bot-url" /></div>
      <div className="tp-bc-buttons">
        <CopyButton copier={copier} target="url" text={PUBLIC_MCP_URL} label="複製網址" />
      </div>
    </>
  );
}

function ForBot({ copier, mode, hint }: { copier: Copier; mode: ConnectMode; hint: string }) {
  return (
    <div className="tp-bc-buttons is-loose">
      <CopyButton copier={copier} target="forBot" text={BOT_TEXT[mode]} label="複製給你的 Bot 看" soft />
      <p className="tp-bc-hint">{hint}</p>
    </div>
  );
}

function OauthStep({ headingRef }: { headingRef: RefObject<HTMLHeadingElement | null> }) {
  const copier = useCopier();
  return (
    <div className="tp-bc-focus" data-testid="connect-bot-oauth">
      <Hero title="把這個網址交給 Bot" sub="連線時會要求登入 Tripline。" headingRef={headingRef} />
      <UrlCopy copier={copier} />
      <ForBot copier={copier} mode="oauth" hint={FOR_BOT_HINT} />
      {copier.node}
    </div>
  );
}

function DoneStep({ created, source, headingRef }: {
  created: AccessTokenCreated;
  source: TokenBot | undefined;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const copier = useCopier();
  const [revoked, setRevoked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revokeOld(bot: TokenBot) {
    setBusy(true);
    setError(null);
    try {
      await revokeMyBot(bot);
      setRevoked(true);
      setConfirming(false);
    } catch {
      setError('撤銷失敗，請重試。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tp-bc-focus" data-testid="connect-bot-done">
      <Hero title="把網址和存取權杖交給 Bot" sub="兩個都填進 Bot 的連線設定。" headingRef={headingRef} />
      <p className="tp-bc-cap-label">網址</p>
      <UrlCopy copier={copier} />
      <p className="tp-bc-cap-label is-later">存取權杖<span className="tp-bc-once">只會顯示這一次</span></p>
      <div className="tp-bc-cap"><Unbroken text={created.token} testId="access-token-plaintext" /></div>
      <div className="tp-bc-buttons">
        <CopyButton copier={copier} target="token" text={created.token} label="複製存取權杖" />
      </div>
      <p className="tp-bc-note">{PASTE_REMINDER}</p>
      <ForBot copier={copier} mode="token" hint={`${FOR_BOT_HINT}說明裡不含存取權杖。`} />
      {copier.node}

      {source && (
        <section className="tp-at-section tp-bc-revoke-old" aria-labelledby="connect-bot-revoke-old-h" data-testid="connect-bot-revoke-old">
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
          onConfirm={() => void revokeOld(source)}
          onCancel={() => { setError(null); setConfirming(false); }}
        />
      )}
    </div>
  );
}

function ConnectFlow({ source, notFound }: { source: TokenBot | undefined; notFound: boolean }) {
  const { user } = useRequireAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { trips } = useMyTrips(user?.id);
  const recreate = source !== undefined;
  const initialStep: ConnectStep = recreate ? 'scopes' : 'mode';
  const step = stepOf(location.state) ?? initialStep;

  const [mode, setMode] = useState<ConnectMode | null>(null);
  const [touched, setTouched] = useState(false);
  const [scopes, setScopes] = useState<AccessScope[]>(() => (source ? [...source.scopes] : [...DEFAULT_ACCESS_SCOPES]));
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
  const dirty = !created && (recreate || touched || trimmedName !== '');

  const reachable: Record<ConnectStep, boolean> = {
    mode: !recreate,
    oauth: mode === 'oauth',
    scopes: tokenFlow,
    trips: tokenFlow && scopes.length > 0,
    details: tokenFlow && scopes.length > 0 && tripsValid,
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

  async function submit() {
    if (busy || !reachable.details || trimmedName === '') return;
    setBusy(true);
    setError(null);
    try {
      const body = { name: trimmedName, scopes: ACCESS_SCOPES.filter((k) => scopes.includes(k)), tripRange, expiresInDays: expiryDays(expiry) };
      const result = unwrap(await typedApi.post('/api/account/access-tokens', { body }));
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
    mode: () => { if (mode) goStep(mode === 'token' ? 'scopes' : 'oauth'); },
    scopes: () => goStep('trips'),
    trips: () => goStep('details'),
  };
  const nextEnabled: Partial<Record<ConnectStep, boolean>> = {
    mode: mode !== null,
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

  const heading: Partial<Record<ConnectStep, string>> = {
    mode: '選擇連線方式',
    scopes: '要讓它做哪些事？',
    trips: '要開放哪些行程？',
    details: '名稱與到期日',
  };
  const stepHeading = heading[step];

  const main = (
    <div className="tp-at-shell" data-testid="connect-bot-page" data-step={step}>
      <TitleBar
        title={pageTitle(step, recreate)}
        back={step === 'done' ? undefined : goBack}
        backLabel={step === initialStep ? '返回 Bot' : '返回上一步'}
        backDisabled={busy}
        actions={action}
      />
      {error && <FormErrorBanner message={error} testId="connect-bot-error" />}
      <form className="tp-at-inner is-form tp-bc-step" onSubmit={(e: FormEvent) => { e.preventDefault(); if (step === 'details') void submit(); else if (nextEnabled[step]) next[step]?.(); }} noValidate>
        {notFound && step === 'mode' && <ErrorBanner message="找不到要重新建立的存取權杖，可能已經撤銷或到期。可以接上一個新的 Bot。" testId="connect-bot-source-missing" />}
        {step !== 'done' && <Progress step={step} />}
        {stepHeading && <h2 className="tp-bc-h" ref={headingRef} tabIndex={-1} id="connect-bot-step-h">{stepHeading}</h2>}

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

        {step === 'oauth' && <OauthStep headingRef={headingRef} />}

        {step === 'scopes' && (
          <>
            {recreate && (
              <p className="tp-at-from" role="note" data-testid="access-token-recreate-note">
                已帶入「{source.name}」的設定，可以先調整再建立。建立後會拿到一組新的存取權杖，要貼回 Bot 的設定取代舊的；舊的那組照原本的 {formatExpiryDate(new Date(source.expiresAt))} 到期，建立後可以選擇撤銷。
              </p>
            )}
            <ScopeFields scopes={scopes} labelledBy="connect-bot-step-h"
              onToggle={(k) => { setTouched(true); setScopes((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k])); }} />
            {scopes.length === 0 && <p className="tp-at-info">至少要勾一項。</p>}
          </>
        )}

        {step === 'trips' && (
          <>
            <TripRangeFields tripRange={tripRange} trips={trips} onChange={(r) => { setTouched(true); setTripRange(r); }} labelledBy="connect-bot-step-h" />
          </>
        )}

        {step === 'details' && (
          <>
            <NameField value={name} onChange={setName} />
            <ExpiryFields value={expiry} onChange={setExpiry} />
            <button type="submit" hidden tabIndex={-1} />
          </>
        )}

        {step === 'done' && created && <DoneStep created={created} source={source} headingRef={headingRef} />}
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
  const [tokens, setTokens] = useState<TokenBot[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  const userId = user?.id;
  useEffect(() => {
    if (!userId || !from) return;
    let alive = true;
    (async () => {
      try {
        const list = await fetchAccessTokens();
        if (alive) setTokens(list.map(toTokenBot));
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
            <TitleBar title="重新建立存取權杖" back={() => navigate(routes.bot())} backLabel="返回 Bot" />
            <div className="tp-at-loading">載入中…</div>
          </div>
        )} bottomNav={<GlobalBottomNav authed={true} />} />
      </>
    );
  }

  const source = from ? tokens?.find((t) => t.id === from) : undefined;
  return <ConnectFlow key={source?.id ?? 'new'} source={source} notFound={Boolean(from) && !source} />;
}
