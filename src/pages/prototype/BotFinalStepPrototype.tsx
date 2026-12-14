import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AppShell from '../../components/shell/AppShell';
import TitleBar from '../../components/shell/TitleBar';
import TitleBarPrimaryAction from '../../components/shell/TitleBarPrimaryAction';
import DesktopSidebar from '../../components/shell/DesktopSidebar';
import GlobalBottomNav from '../../components/shell/GlobalBottomNav';
import Icon from '../../components/shared/Icon';
import { ACCESS_TOKENS_STYLES } from '../../components/access-tokens/accessTokensStyles';
import type { MyTrip } from '../../hooks/useMyTrips';

const FAKE_URL = 'https://tripline.example/mcp';
const FAKE_TOKEN = 'tpat_demo_7Qm2xK9vR4nL8wB3sJ6hF1dY5cT0pZaE';
const TOKEN_SLOT = '<在設定畫面填入你的存取權杖>';
const PASTE_REMINDER = '存取權杖請貼進 Bot 的連線設定欄位，不要直接貼進對話或提示詞。';
const FOR_BOT_HINT_LOGIN = '複製一段連線說明貼給 Bot，它就知道怎麼接上 Tripline。';
const FOR_BOT_HINT_TOKEN = '複製一段連線說明貼給 Bot，它就知道怎麼接上 Tripline。說明裡不含存取權杖。';
const COPIED: Record<string, string> = { url: '已複製網址', token: '已複製存取權杖', forbot: '已複製給 Bot 的連線說明' };

export const BOT_TEXT_TOKEN = `請幫我把 Tripline（旅遊行程規劃服務）加成 MCP 連線（Streamable HTTP）。

網址：${FAKE_URL}
驗證方式：每個請求帶 HTTP header「Authorization: Bearer ${TOKEN_SLOT}」

${PASTE_REMINDER}我不會在對話裡給你存取權杖。
請告訴我在你的設定裡，網址和存取權杖分別要填在哪個欄位；如果你不支援帶 header 的連線，也請直接告訴我。`;

export const BOT_TEXT_LOGIN = `請幫我把 Tripline（旅遊行程規劃服務）加成 MCP 連線。

網址：${FAKE_URL}
連線時會要求登入 Tripline，由我在跳出的頁面登入並同意權限。
請告訴我在你的設定裡，這個網址要加在哪裡。`;

const TRIPS: MyTrip[] = [
  { tripId: 'okinawa-2026', name: '沖繩五日', startDate: '2026-12-24', endDate: '2026-12-28', role: 'owner', countries: 'JP' },
  { tripId: 'kyoto-2026', name: '京都賞楓', startDate: '2026-11-20', endDate: '2026-11-24', role: 'member', countries: 'JP' },
];

const STYLES = `
.tp-bfs-focus { max-width: 480px; margin: 0 auto; padding: 40px 20px 140px; display: flex; flex-direction: column; align-items: stretch; text-align: center; }
@media (min-width: 761px) { .tp-bfs-focus { padding-top: 72px; } }
.tp-bfs-icon { align-self: center; width: 64px; height: 64px; border-radius: 50%; background: var(--color-accent-subtle, var(--color-tertiary)); color: var(--color-accent-fill); display: grid; place-items: center; margin-bottom: 16px; }
.tp-bfs-icon .svg-icon, .tp-bfs-icon svg { width: 32px; height: 32px; }
.tp-bfs-title { margin: 0; font-size: var(--font-size-title2, 1.375rem); font-weight: 800; color: var(--color-foreground); }
.tp-bfs-sub { margin: 8px 0 24px; font-size: var(--font-size-callout); color: var(--color-muted); line-height: 1.55; }
.tp-bfs-cap-label { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0 0 8px; font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-muted); }
.tp-bfs-cap-label + .tp-bfs-cap, .tp-bfs-cap + .tp-bfs-cap-label { margin-top: 0; }
.tp-bfs-cap { display: flex; align-items: center; gap: 8px; min-height: 56px; padding: 8px 8px 8px 22px; border-radius: var(--radius-full); background: var(--color-tertiary); color: var(--color-foreground); font-family: 'SF Mono', ui-monospace, monospace; font-size: var(--font-size-footnote); text-align: left; box-sizing: border-box; }
.tp-bfs-cap.is-center { justify-content: center; padding: 14px 22px; font-size: var(--font-size-callout); text-align: center; }
.tp-bfs-cap code { flex: 1; min-width: 0; word-break: break-all; line-height: 1.5; }
.tp-bfs-cap .tp-btn { flex-shrink: 0; border-radius: var(--radius-full); }
.tp-bfs-gap { height: 20px; }
.tp-bfs-once { display: inline-flex; align-items: center; font-size: var(--font-size-caption2); font-weight: 700; padding: 2px 8px; border-radius: var(--radius-full); background: var(--color-warning-bg); color: var(--color-foreground); }
.tp-bfs-note { display: flex; gap: 8px; align-items: flex-start; margin: 12px 4px 0; font-size: var(--font-size-footnote); line-height: 1.55; color: var(--color-foreground); text-align: left; }
.tp-bfs-note::before { content: '!'; flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warning); color: var(--color-background); font-weight: 800; font-size: 0.6875rem; margin-top: 1px; }
.tp-bfs-actions { display: flex; flex-direction: column; gap: 12px; margin-top: 28px; }
.tp-bfs-actions .tp-btn { width: 100%; min-height: 52px; font-size: var(--font-size-callout); }
.tp-bfs-soft { background: var(--color-tertiary); border-color: transparent; color: var(--color-accent-fill); }
.tp-bfs-hint { margin: 0 8px; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; }
.tp-bfs-mini { display: flex; align-items: center; gap: 10px; margin-top: 0; padding: 12px 8px 12px 18px; border: 1px solid var(--color-border); border-radius: var(--radius-full); background: var(--color-background); text-align: left; }
.tp-bfs-mini code { flex: 1; min-width: 0; font-family: 'SF Mono', ui-monospace, monospace; font-size: var(--font-size-footnote); word-break: break-all; }
.tp-bfs-mini .tp-btn { flex-shrink: 0; border-radius: var(--radius-full); }

.tp-bfs-actions.is-tight { margin-top: 16px; }
.tp-bfs-url-label { margin-top: 28px; }
.tp-bfs-toast { position: fixed; left: 50%; bottom: calc(env(safe-area-inset-bottom, 0px) + 112px); transform: translateX(-50%); z-index: 9500; background: var(--color-foreground); color: var(--color-background); padding: 10px 18px; border-radius: var(--radius-full); font-size: var(--font-size-footnote); font-weight: 600; box-shadow: var(--shadow-lg); white-space: nowrap; }
@media (min-width: 761px) { .tp-bfs-toast { bottom: 32px; } }
.tp-bfs-toast-slot { position: absolute; width: 1px; height: 1px; overflow: hidden; }
.tp-bfs-drawer { position: fixed; top: 0; right: 0; bottom: 0; width: min(520px, 100vw); z-index: 10001; background: #1b1b1b; color: #f2f2f2; box-shadow: -8px 0 32px rgba(0,0,0,.35); overflow: auto; padding: 20px; box-sizing: border-box; font-size: 13px; }
.tp-bfs-drawer h2 { margin: 0 0 4px; font-size: 15px; }
.tp-bfs-drawer h3 { margin: 20px 0 8px; font-size: 13px; color: #c9c9c9; }
.tp-bfs-drawer pre { margin: 0; white-space: pre-wrap; word-break: break-all; background: #000; border-radius: 10px; padding: 14px; font: 12.5px/1.6 'SF Mono', ui-monospace, monospace; }
.tp-bfs-drawer button { border: 0; background: #fff; color: #111; border-radius: 8px; padding: 4px 10px; font: inherit; cursor: pointer; }
.tp-bfs-drawer-h { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
`;

function useCopier() {
  const [toast, setToast] = useState<{ id: string; ok: boolean; n: number } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2000);
    return () => window.clearTimeout(t);
  }, [toast]);
  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToast((p) => ({ id, ok: true, n: (p?.n ?? 0) + 1 }));
    } catch {
      setToast((p) => ({ id, ok: false, n: (p?.n ?? 0) + 1 }));
    }
  }
  const node = toast ? <div className="tp-bfs-toast" role="status" key={toast.n}>{toast.ok ? COPIED[toast.id] : '複製失敗，請選取文字手動複製。'}</div> : <div className="tp-bfs-toast-slot" role="status" />;
  return { copy, node };
}
type Copier = ReturnType<typeof useCopier>;

function CopyButton({ copier, id, text, label, ariaLabel, className = 'tp-btn' }: { copier: Copier; id: string; text: string; label: string; ariaLabel?: string; className?: string }) {
  return (
    <button type="button" className={className} aria-label={ariaLabel} onClick={() => void copier.copy(id, text)} data-testid={`bfs-copy-${id}`}>
      {label}
    </button>
  );
}

function Shell({ title, done, copier, children }: { title: string; done: () => void; copier: Copier; children: ReactNode }) {
  return (
    <AppShell
      sidebar={<DesktopSidebar user={{ name: '小雷', email: 'ray@example.com' }} trips={TRIPS} tripsStatus="ready" activeTripId={null} />}
      bottomNav={<GlobalBottomNav authed />}
      main={(
        <div className="tp-at-shell">
          <TitleBar title={title} actions={<TitleBarPrimaryAction label="完成" onClick={done} testId="bfs-done" />} />
          <div className="tp-bfs-focus">{children}</div>
          {copier.node}
        </div>
      )}
    />
  );
}

function Hero({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <span className="tp-bfs-icon"><Icon name="nav-bot" /></span>
      <h2 className="tp-bfs-title">{title}</h2>
      <p className="tp-bfs-sub">{sub}</p>
    </>
  );
}

function ForBot({ copier, text, hint }: { copier: Copier; text: string; hint: string }) {
  return (
    <div className="tp-bfs-actions">
      <CopyButton copier={copier} id="forbot" text={text} label="複製給你的 Bot 看" className="tp-btn tp-bfs-soft" />
      <p className="tp-bfs-hint">{hint}</p>
    </div>
  );
}

function Capsule({ copier, id, text, ariaLabel }: { copier: Copier; id: string; text: string; ariaLabel: string }) {
  return (
    <div className="tp-bfs-cap"><code>{text}</code><CopyButton copier={copier} id={id} text={text} label="複製" ariaLabel={ariaLabel} /></div>
  );
}

const TokenLabel = () => <p className="tp-bfs-cap-label">存取權杖<span className="tp-bfs-once">只會顯示這一次</span></p>;

interface VariantProps { done: () => void }

function Login({ done }: VariantProps) {
  const copier = useCopier();
  return (
    <Shell title="用 Tripline 帳號登入" done={done} copier={copier}>
      <Hero title="把這個網址交給 Bot" sub="連線時會要求登入 Tripline。" />
      <div className="tp-bfs-cap is-center"><code>{FAKE_URL}</code></div>
      <div className="tp-bfs-actions">
        <CopyButton copier={copier} id="url" text={FAKE_URL} label="複製網址" className="tp-btn tp-btn-primary" />
      </div>
      <ForBot copier={copier} text={BOT_TEXT_LOGIN} hint={FOR_BOT_HINT_LOGIN} />
    </Shell>
  );
}

function TokenC1({ done }: VariantProps) {
  const copier = useCopier();
  return (
    <Shell title="存取權杖已建立" done={done} copier={copier}>
      <Hero title="把網址和存取權杖交給 Bot" sub="兩個都填進 Bot 的連線設定。" />
      <p className="tp-bfs-cap-label">網址</p>
      <Capsule copier={copier} id="url" text={FAKE_URL} ariaLabel="複製網址" />
      <div className="tp-bfs-gap" />
      <TokenLabel />
      <Capsule copier={copier} id="token" text={FAKE_TOKEN} ariaLabel="複製存取權杖" />
      <p className="tp-bfs-note">{PASTE_REMINDER}</p>
      <ForBot copier={copier} text={BOT_TEXT_TOKEN} hint={FOR_BOT_HINT_TOKEN} />
    </Shell>
  );
}

function TokenC2({ done }: VariantProps) {
  const copier = useCopier();
  return (
    <Shell title="存取權杖已建立" done={done} copier={copier}>
      <Hero title="把網址和存取權杖交給 Bot" sub="兩個都填進 Bot 的連線設定。" />
      <TokenLabel />
      <div className="tp-bfs-cap is-center"><code>{FAKE_TOKEN}</code></div>
      <div className="tp-bfs-actions is-tight">
        <CopyButton copier={copier} id="token" text={FAKE_TOKEN} label="複製存取權杖" className="tp-btn tp-btn-primary" />
      </div>
      <p className="tp-bfs-note">{PASTE_REMINDER}</p>
      <p className="tp-bfs-cap-label tp-bfs-url-label">網址</p>
      <div className="tp-bfs-mini">
        <code>{FAKE_URL}</code>
        <CopyButton copier={copier} id="url" text={FAKE_URL} label="複製" ariaLabel="複製網址" />
      </div>
      <ForBot copier={copier} text={BOT_TEXT_TOKEN} hint={FOR_BOT_HINT_TOKEN} />
    </Shell>
  );
}

type Screen = 'token' | 'login';
const SCREENS: Record<Screen, { label: string; variants: { key: string; name: string; C: (p: VariantProps) => ReactNode }[] }> = {
  token: {
    label: '用存取權杖',
    variants: [
      { key: 'C1', name: '網址、權杖兩個膠囊上下排', C: TokenC1 },
      { key: 'C2', name: '主按鈕複製存取權杖＋網址小膠囊', C: TokenC2 },
    ],
  },
  login: {
    label: '用 Tripline 帳號登入',
    variants: [
      { key: 'C', name: '置中單一焦點', C: Login },
    ],
  },
};

function BotTextDrawer({ onClose }: { onClose: () => void }) {
  return (
    <aside className="tp-bfs-drawer" data-testid="bfs-drawer" aria-label="複製給 Bot 的文字">
      <div className="tp-bfs-drawer-h">
        <h2>「複製給你的 Bot 看」實際複製出的文字</h2>
        <button type="button" onClick={onClose}>關閉</button>
      </div>
      <h3>用存取權杖</h3>
      <pre>{BOT_TEXT_TOKEN}</pre>
      <h3>用 Tripline 帳號登入</h3>
      <pre>{BOT_TEXT_LOGIN}</pre>
    </aside>
  );
}

function PrototypeBar({ screen, variant, drawer, set }: { screen: Screen; variant: string; drawer: boolean; set: (k: string, v: string | null) => void }) {
  const def = SCREENS[screen];
  const idx = def.variants.findIndex((v) => v.key === variant);
  const go = (d: number) => set('variant', def.variants[(idx + d + def.variants.length) % def.variants.length]!.key);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!import.meta.env.DEV) return null;
  const btn = { border: 0, background: 'rgba(255,255,255,.14)', color: '#fff', font: 'inherit', cursor: 'pointer', padding: '3px 8px', borderRadius: 10 } as const;
  const on = { ...btn, background: '#fff', color: '#111' };
  return (
    <div data-testid="prototype-bar" style={{ position: 'fixed', left: '50%', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 96px)', transform: 'translateX(-50%)', zIndex: 10000, background: '#111', color: '#fff', borderRadius: 16, padding: '8px 10px', boxShadow: '0 6px 24px rgba(0,0,0,.35)', display: 'grid', gap: 6, width: 'max-content', maxWidth: 'calc(100vw - 16px)', fontSize: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
        {(Object.keys(SCREENS) as Screen[]).map((s) => <button key={s} type="button" style={s === screen ? on : btn} onClick={() => set('screen', s)}>{SCREENS[s].label}</button>)}
        <button type="button" style={drawer ? on : btn} onClick={() => set('drawer', drawer ? null : '1')}>給 Bot 的文字</button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
        <button type="button" style={{ ...btn, background: 'transparent' }} onClick={() => go(-1)} aria-label="上一個變體">◀</button>
        <strong>{variant}</strong><span style={{ opacity: 0.85 }}>{def.variants[idx]?.name}</span>
        <button type="button" style={{ ...btn, background: 'transparent' }} onClick={() => go(1)} aria-label="下一個變體">▶</button>
      </div>
    </div>
  );
}

export default function BotFinalStepPrototype() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const screen: Screen = sp.get('screen') === 'login' ? 'login' : 'token';
  const def = SCREENS[screen];
  const v = def.variants.find((x) => x.key === (sp.get('variant') ?? '').toUpperCase()) ?? def.variants[0]!;
  const drawer = sp.get('drawer') === '1';
  const showBar = sp.get('bar') !== '0';
  const set = (k: string, val: string | null) => {
    const n = new URLSearchParams(sp);
    if (val === null) n.delete(k);
    else n.set(k, val);
    setSp(n, { replace: true });
  };
  useEffect(() => { document.title = `prototype · ${def.label} ${v.key}`; }, [def.label, v.key]);
  const Current = v.C;
  return (
    <div data-testid="prototype-bot-final-step" data-screen={screen} data-variant={v.key}>
      <style>{ACCESS_TOKENS_STYLES + STYLES}</style>
      <Current key={`${screen}-${v.key}`} done={() => navigate('/bot')} />
      {drawer && <BotTextDrawer onClose={() => set('drawer', null)} />}
      {showBar && <PrototypeBar screen={screen} variant={v.key} drawer={drawer} set={set} />}
    </div>
  );
}
