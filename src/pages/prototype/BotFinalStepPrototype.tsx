import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AppShell from '../../components/shell/AppShell';
import TitleBar from '../../components/shell/TitleBar';
import TitleBarPrimaryAction from '../../components/shell/TitleBarPrimaryAction';
import DesktopSidebar from '../../components/shell/DesktopSidebar';
import GlobalBottomNav from '../../components/shell/GlobalBottomNav';
import { ACCESS_TOKENS_STYLES } from '../../components/access-tokens/accessTokensStyles';
import { useCopy } from '../../components/access-tokens/AccessTokenFields';
import type { MyTrip } from '../../hooks/useMyTrips';

const FAKE_URL = 'https://api.tripline.example/bot';
const FAKE_TOKEN = 'tpat_demo_7Qm2xK9vR4nL8wB3sJ6hF1dY5cT0pZaE';
const TOKEN_SLOT = '<在設定畫面填入你的存取權杖>';
const BOT_NAME = '我的 MuseBot';
const PASTE_REMINDER = '存取權杖請貼進 Bot 的連線設定欄位，不要直接貼進對話或提示詞。';
const FOR_BOT_HINT = '不知道要填在哪裡？把連線說明貼給你的 Bot，它會告訴你。';

export const BOT_TEXT_TOKEN = `我想把 Tripline（旅遊行程規劃服務）接上你，讓你可以存取我的行程。連線資訊如下：

- 類型：遠端 MCP 伺服器（Streamable HTTP）
- 網址：${FAKE_URL}
- 驗證：存取權杖，每個請求都要帶這個 header：
  Authorization: Bearer ${TOKEN_SLOT}

${PASTE_REMINDER}我不會在對話裡把權杖給你。

請告訴我在你的設定裡，網址和存取權杖分別要填在哪個欄位。如果你不支援帶 header 的 MCP 連線，也請直接告訴我。`;

export const BOT_TEXT_LOGIN = `我想把 Tripline（旅遊行程規劃服務）接上你。連線資訊如下：

- 類型：遠端 MCP 伺服器
- 網址：${FAKE_URL}
- 連線時會要求登入 Tripline，由我在跳出的頁面登入並同意權限。

請告訴我在你的設定裡，這個網址要加在哪裡。`;

const TRIPS: MyTrip[] = [
  { tripId: 'okinawa-2026', name: '沖繩五日', startDate: '2026-12-24', endDate: '2026-12-28', role: 'owner', countries: 'JP' },
  { tripId: 'kyoto-2026', name: '京都賞楓', startDate: '2026-11-20', endDate: '2026-11-24', role: 'member', countries: 'JP' },
];

const STYLES = `
.tp-bfs-progress { margin: 4px 4px 16px; font-size: var(--font-size-footnote); font-weight: 600; color: var(--color-muted); }
.tp-bfs-progress-bar { display: flex; gap: 6px; margin-top: 8px; }
.tp-bfs-progress-bar span { flex: 1; height: 6px; border-radius: var(--radius-full); background: var(--color-accent-fill); }
.tp-bfs-h { margin: 0 4px 6px; font-size: var(--font-size-title3); font-weight: 700; }
.tp-bfs-note { display: flex; gap: 8px; align-items: flex-start; margin: 8px 4px 0; font-size: var(--font-size-footnote); line-height: 1.55; color: var(--color-foreground); }
.tp-bfs-note::before { content: '!'; flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warning); color: var(--color-background); font-weight: 800; font-size: 0.6875rem; margin-top: 1px; }
.tp-bfs-forbot { display: flex; gap: 16px; align-items: center; padding: 16px 20px; }
.tp-bfs-forbot p { flex: 1; margin: 0; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; }
.tp-bfs-forbot .tp-btn { flex-shrink: 0; }
.tp-bfs-once { display: inline-flex; align-items: center; font-size: var(--font-size-caption2); font-weight: 700; padding: 2px 8px; border-radius: var(--radius-full); background: var(--color-warning-bg); color: var(--color-foreground); margin-left: 8px; vertical-align: 1px; }
.tp-bfs-list { list-style: none; margin: 0; padding: 0; }
.tp-bfs-list li { display: flex; gap: 10px; padding: 10px 20px; font-size: var(--font-size-footnote); line-height: 1.55; }
.tp-bfs-list li + li { border-top: 1px solid var(--color-border); }
.tp-bfs-list .n { flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; background: var(--color-tertiary); display: grid; place-items: center; font-weight: 700; font-size: var(--font-size-caption2); }

.tp-bfs-step { display: grid; grid-template-columns: 32px 1fr; gap: 14px; padding: 18px 20px; }
.tp-bfs-step + .tp-bfs-step { border-top: 1px solid var(--color-border); }
.tp-bfs-num { width: 32px; height: 32px; border-radius: 50%; background: var(--color-accent-fill); color: var(--color-accent-foreground); display: grid; place-items: center; font-weight: 800; }
.tp-bfs-num.is-done { background: var(--color-tertiary); color: var(--color-foreground); }
.tp-bfs-step h3 { margin: 4px 0 8px; font-size: var(--font-size-callout); font-weight: 700; }
.tp-bfs-step .tp-at-code + .tp-bfs-note { margin-left: 0; }
.tp-bfs-check { display: flex; gap: 10px; align-items: center; margin-top: 12px; min-height: 44px; font-size: var(--font-size-footnote); font-weight: 600; cursor: pointer; }
.tp-bfs-check input { width: 20px; height: 20px; margin: 0; accent-color: var(--color-accent-fill); }
.tp-bfs-or { display: flex; align-items: center; gap: 10px; color: var(--color-muted); font-size: var(--font-size-footnote); margin: 16px 4px; }
.tp-bfs-or::before, .tp-bfs-or::after { content: ''; flex: 1; height: 1px; background: var(--color-border); }
.tp-bfs-gate { font-size: var(--font-size-footnote); color: var(--color-muted); margin: 8px 4px 0; }

.tp-bfs-hero { background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 24px 20px; text-align: center; margin-bottom: 8px; }
.tp-bfs-hero h3 { margin: 0 0 6px; font-size: var(--font-size-headline); }
.tp-bfs-hero p { margin: 0 auto 16px; max-width: 44ch; font-size: var(--font-size-footnote); color: var(--color-muted); line-height: 1.55; }
.tp-bfs-hero .tp-btn { min-width: 220px; }
.tp-bfs-kv { display: grid; grid-template-columns: 96px 1fr auto; gap: 8px 12px; align-items: center; padding: 14px 20px; }
.tp-bfs-kv + .tp-bfs-kv { border-top: 1px solid var(--color-border); }
.tp-bfs-kv dt { font-size: var(--font-size-footnote); font-weight: 700; color: var(--color-muted); }
.tp-bfs-kv dd { margin: 0; min-width: 0; font-family: 'SF Mono', ui-monospace, monospace; font-size: var(--font-size-footnote); word-break: break-all; }
.tp-bfs-kv .tp-bfs-note { grid-column: 2 / -1; margin: 0; font-family: inherit; }
.tp-bfs-kv-once { grid-column: 2 / -1; margin-top: -4px; }
.tp-bfs-kv-once .tp-bfs-once { margin-left: 0; }

.tp-bfs-drawer { position: fixed; top: 0; right: 0; bottom: 0; width: min(520px, 100vw); z-index: 10001; background: #1b1b1b; color: #f2f2f2; box-shadow: -8px 0 32px rgba(0,0,0,.35); overflow: auto; padding: 20px; box-sizing: border-box; font-size: 13px; }
.tp-bfs-drawer h2 { margin: 0 0 4px; font-size: 15px; }
.tp-bfs-drawer h3 { margin: 20px 0 8px; font-size: 13px; color: #c9c9c9; }
.tp-bfs-drawer pre { margin: 0; white-space: pre-wrap; word-break: break-all; background: #000; border-radius: 10px; padding: 14px; font: 12.5px/1.6 'SF Mono', ui-monospace, monospace; }
.tp-bfs-drawer button { border: 0; background: #fff; color: #111; border-radius: 8px; padding: 4px 10px; font: inherit; cursor: pointer; }
.tp-bfs-drawer-h { display: flex; justify-content: space-between; align-items: center; gap: 12px; }

@media (max-width: 600px) {
  .tp-bfs-forbot { flex-direction: column; align-items: stretch; }
  .tp-bfs-kv { grid-template-columns: 1fr auto; padding: 14px 16px; }
  .tp-bfs-kv dt { grid-column: 1 / -1; }
  .tp-bfs-kv .tp-bfs-note, .tp-bfs-kv-once { grid-column: 1 / -1; }
  .tp-bfs-step { padding: 16px; gap: 12px; }
  .tp-bfs-hero .tp-btn { width: 100%; min-width: 0; }
}
`;

type Copier = ReturnType<typeof useCopy>;

function CopyButton({ copier, id, text, label = '複製', primary = false }: { copier: Copier; id: string; text: string; label?: string; primary?: boolean }) {
  return (
    <button type="button" className={`tp-btn${primary ? ' tp-btn-primary' : ''}`} onClick={() => void copier.copy(id, text)} data-testid={`bfs-copy-${id}`}>
      {copier.label(id, label)}
    </button>
  );
}

function CodeRow({ copier, id, text }: { copier: Copier; id: string; text: string }) {
  return (
    <div className="tp-at-code">
      <code>{text}</code>
      <CopyButton copier={copier} id={id} text={text} />
    </div>
  );
}

function Shell({ done, doneDisabled, children }: { done: () => void; doneDisabled?: boolean; children: ReactNode }) {
  return (
    <AppShell
      sidebar={<DesktopSidebar user={{ name: '小雷', email: 'ray@example.com' }} trips={TRIPS} tripsStatus="ready" activeTripId={null} />}
      bottomNav={<GlobalBottomNav authed />}
      main={(
        <div className="tp-at-shell">
          <TitleBar title="接上新的 Bot" actions={<TitleBarPrimaryAction label="完成" onClick={done} disabled={doneDisabled} testId="bfs-done" />} />
          <div className="tp-at-inner is-form">{children}</div>
        </div>
      )}
    />
  );
}

function Progress() {
  return (
    <div className="tp-bfs-progress">
      第 4 步，共 4 步 · 完成
      <div className="tp-bfs-progress-bar" aria-hidden="true"><span /><span /><span /><span /></div>
    </div>
  );
}

function ForBotSection({ copier, text }: { copier: Copier; text: string }) {
  return (
    <section className="tp-at-section" aria-label="複製給你的 Bot 看">
      <div className="tp-bfs-forbot">
        <p>{FOR_BOT_HINT}</p>
        <CopyButton copier={copier} id="forbot" text={text} label="複製給你的 Bot 看" />
      </div>
    </section>
  );
}

interface VariantProps { done: () => void }

function TokenA({ done }: VariantProps) {
  const copier = useCopy();
  return (
    <Shell done={done}>
      <Progress />
      <h2 className="tp-bfs-h">已建立「{BOT_NAME}」</h2>
      <p className="tp-at-lead">在 Bot 的連線設定填入網址和存取權杖。</p>
      <div className="tp-at-warn">
        <span className="tp-at-warn-icon" aria-hidden="true">!</span>
        <div><b>存取權杖只會顯示這一次</b>離開這一頁就看不到了，遺失只能撤銷再建立一組新的。</div>
      </div>
      <span className="tp-at-label">網址</span>
      <CodeRow copier={copier} id="url" text={FAKE_URL} />
      <span className="tp-at-label">存取權杖</span>
      <CodeRow copier={copier} id="token" text={FAKE_TOKEN} />
      <p className="tp-bfs-note">{PASTE_REMINDER}</p>
      <div style={{ height: 20 }} />
      <ForBotSection copier={copier} text={BOT_TEXT_TOKEN} />
    </Shell>
  );
}

function TokenB({ done }: VariantProps) {
  const copier = useCopy();
  const [urlDone, setUrlDone] = useState(false);
  const [tokenDone, setTokenDone] = useState(false);
  return (
    <Shell done={done} doneDisabled={!(urlDone && tokenDone)}>
      <Progress />
      <h2 className="tp-bfs-h">已建立「{BOT_NAME}」</h2>
      <p className="tp-at-lead">照著兩步填進 Bot 的連線設定，都勾好就能按完成。</p>
      <section className="tp-at-section">
        <div className="tp-bfs-step">
          <span className={`tp-bfs-num${urlDone ? ' is-done' : ''}`}>{urlDone ? '✓' : '1'}</span>
          <div>
            <h3>把網址填進 Bot 的連線設定</h3>
            <CodeRow copier={copier} id="url" text={FAKE_URL} />
            <label className="tp-bfs-check"><input type="checkbox" checked={urlDone} onChange={(e) => setUrlDone(e.target.checked)} />網址填好了</label>
          </div>
        </div>
        <div className="tp-bfs-step">
          <span className={`tp-bfs-num${tokenDone ? ' is-done' : ''}`}>{tokenDone ? '✓' : '2'}</span>
          <div>
            <h3>把存取權杖貼進同一個連線設定<span className="tp-bfs-once">只會顯示這一次</span></h3>
            <CodeRow copier={copier} id="token" text={FAKE_TOKEN} />
            <p className="tp-bfs-note">{PASTE_REMINDER}</p>
            <label className="tp-bfs-check"><input type="checkbox" checked={tokenDone} onChange={(e) => setTokenDone(e.target.checked)} />存取權杖貼好了</label>
          </div>
        </div>
      </section>
      <div className="tp-bfs-or">卡住了？</div>
      <ForBotSection copier={copier} text={BOT_TEXT_TOKEN} />
      {!(urlDone && tokenDone) && <p className="tp-bfs-gate">兩項都勾好才能按完成。離開這一頁就看不到存取權杖了。</p>}
    </Shell>
  );
}

function TokenC({ done }: VariantProps) {
  const copier = useCopy();
  return (
    <Shell done={done}>
      <Progress />
      <h2 className="tp-bfs-h">已建立「{BOT_NAME}」</h2>
      <div className="tp-bfs-hero">
        <h3>先問你的 Bot 要填在哪裡</h3>
        <p>把連線說明貼給 Bot，它會告訴你網址和存取權杖分別要填進哪個欄位。</p>
        <CopyButton copier={copier} id="forbot" text={BOT_TEXT_TOKEN} label="複製給你的 Bot 看" primary />
      </div>
      <div className="tp-bfs-or">再把這兩項填進 Bot 的連線設定</div>
      <section className="tp-at-section">
        <dl style={{ margin: 0 }}>
          <div className="tp-bfs-kv">
            <dt>網址</dt>
            <dd>{FAKE_URL}</dd>
            <CopyButton copier={copier} id="url" text={FAKE_URL} />
          </div>
          <div className="tp-bfs-kv">
            <dt>存取權杖</dt>
            <dd>{FAKE_TOKEN}</dd>
            <CopyButton copier={copier} id="token" text={FAKE_TOKEN} />
            <div className="tp-bfs-kv-once"><span className="tp-bfs-once">只會顯示這一次</span></div>
            <p className="tp-bfs-note">{PASTE_REMINDER}</p>
          </div>
        </dl>
      </section>
    </Shell>
  );
}

function LoginA({ done }: VariantProps) {
  const copier = useCopy();
  return (
    <Shell done={done}>
      <h2 className="tp-bfs-h">在 Bot 填入網址</h2>
      <p className="tp-at-lead">在 Bot 的連線設定加入這個網址。</p>
      <span className="tp-at-label">網址</span>
      <CodeRow copier={copier} id="url" text={FAKE_URL} />
      <span className="tp-at-label">接下來</span>
      <section className="tp-at-section">
        <ol className="tp-bfs-list">
          <li><span className="n">1</span>Bot 連線時會要求登入 Tripline，用你的帳號登入。</li>
          <li><span className="n">2</span>確認要給它的權限，按同意。</li>
          <li><span className="n">3</span>完成後它會出現在「我的 Bot」，可隨時撤銷。</li>
        </ol>
      </section>
      <ForBotSection copier={copier} text={BOT_TEXT_LOGIN} />
    </Shell>
  );
}

function LoginB({ done }: VariantProps) {
  const copier = useCopy();
  return (
    <Shell done={done}>
      <h2 className="tp-bfs-h">用 Tripline 帳號登入</h2>
      <p className="tp-at-lead">三步接上，前兩步在 Bot 那邊做。</p>
      <section className="tp-at-section">
        <div className="tp-bfs-step">
          <span className="tp-bfs-num">1</span>
          <div>
            <h3>把網址加進 Bot 的連線設定</h3>
            <CodeRow copier={copier} id="url" text={FAKE_URL} />
            <div className="tp-bfs-forbot" style={{ padding: '12px 0 0' }}>
              <p>{FOR_BOT_HINT}</p>
              <CopyButton copier={copier} id="forbot" text={BOT_TEXT_LOGIN} label="複製給你的 Bot 看" />
            </div>
          </div>
        </div>
        <div className="tp-bfs-step">
          <span className="tp-bfs-num">2</span>
          <div>
            <h3>連線時登入 Tripline</h3>
            <p className="tp-at-lead" style={{ margin: 0 }}>Bot 會開啟 Tripline 登入頁，登入後確認要給它的權限，按同意。</p>
          </div>
        </div>
        <div className="tp-bfs-step">
          <span className="tp-bfs-num">3</span>
          <div>
            <h3>回到這裡按完成</h3>
            <p className="tp-at-lead" style={{ margin: 0 }}>它會出現在「我的 Bot」，可隨時撤銷。</p>
          </div>
        </div>
      </section>
    </Shell>
  );
}

function LoginC({ done }: VariantProps) {
  const copier = useCopy();
  return (
    <Shell done={done}>
      <h2 className="tp-bfs-h">用 Tripline 帳號登入</h2>
      <div className="tp-bfs-hero">
        <h3>先問你的 Bot 要填在哪裡</h3>
        <p>把連線說明貼給 Bot，它會告訴你網址要加在哪裡。連線時會要求你登入 Tripline。</p>
        <CopyButton copier={copier} id="forbot" text={BOT_TEXT_LOGIN} label="複製給你的 Bot 看" primary />
      </div>
      <div className="tp-bfs-or">再把網址加進 Bot 的連線設定</div>
      <section className="tp-at-section">
        <dl style={{ margin: 0 }}>
          <div className="tp-bfs-kv">
            <dt>網址</dt>
            <dd>{FAKE_URL}</dd>
            <CopyButton copier={copier} id="url" text={FAKE_URL} />
          </div>
        </dl>
      </section>
    </Shell>
  );
}

type Screen = 'token' | 'login';
const SCREENS: Record<Screen, { label: string; variants: { key: string; name: string; C: (p: VariantProps) => ReactNode }[] }> = {
  token: {
    label: '用存取權杖',
    variants: [
      { key: 'A', name: '欄位清單＋底部說明卡', C: TokenA },
      { key: 'B', name: '編號步驟＋勾選才能完成', C: TokenB },
      { key: 'C', name: '先複製給 Bot＋再自己填', C: TokenC },
    ],
  },
  login: {
    label: '用 Tripline 帳號登入',
    variants: [
      { key: 'A', name: '網址＋接下來清單＋底部說明卡', C: LoginA },
      { key: 'B', name: '三步驟時間軸', C: LoginB },
      { key: 'C', name: '先複製給 Bot＋再自己填', C: LoginC },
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
  const v = def.variants.find((x) => x.key === (sp.get('variant') ?? 'A').toUpperCase()) ?? def.variants[0]!;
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
