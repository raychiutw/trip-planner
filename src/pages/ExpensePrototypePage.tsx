/**
 * PROTOTYPE（#1828）：Web 分帳頁的版面原型。丟棄式程式碼，只在 prototype/1828-expense-ui 分支。
 *
 * 問題：主 tab 變五個後，三種寬度（<720 膠囊、720–1023 頂部列、≥1024 側欄）怎麼放？
 * 桌機分帳頁的版面、記支出／還款／成員這類操作頁在桌機怎麼呈現？Web 的衝突待處理長怎樣？
 *
 * 網址參數：
 *   ?variant=A|B|C   桌機版面（A 單欄＋操作開右欄、B 主區雙欄、C 右欄常駐結算）
 *   ?op=expense|repay|members|conflict   操作頁（≥1024 開在右欄，<1024 取代主區）
 * 底部紫色膠囊是原型切換器，不是設計的一部分。不打 API、全是假資料。
 */
import { useEffect, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import AccountCircle from '../components/shell/AccountCircle';
import StackPanelHeader from '../components/shell/StackPanelHeader';
import Icon from '../components/shared/Icon';

type Cur = { code: string; symbol: string; name: string };
const JPY: Cur = { code: 'JPY', symbol: '¥', name: '日圓' };
const TWD: Cur = { code: 'TWD', symbol: 'NT$', name: '新台幣' };
const fmt = (c: Cur, n: number) => `${n < 0 ? '−' : ''}${c.symbol}${Math.abs(n).toLocaleString('en-US')}`;

const MEMBERS = [
  { id: 'm1', name: '阿明', initial: '明', linked: true },
  { id: 'm2', name: '小美', initial: '美', linked: true },
  { id: 'm3', name: '大雄', initial: '雄', linked: true },
  { id: 'm4', name: '阿明的媽媽', initial: '媽', linked: false },
  { id: 'm5', name: '小宇（小孩）', initial: '宇', linked: false },
];
const m = (id: string) => MEMBERS.find((x) => x.id === id)!;

const EXPENSES = [
  { id: 'e5', date: '3/14（日）', title: '民宿三晚', cur: TWD, amount: 18000, payer: 'm1', n: 4, mode: '指定金額', cat: '住宿' },
  { id: 'e3', date: '3/13（六）', title: '居酒屋續攤', cur: JPY, amount: 12500, payer: 'm3', n: 3, mode: '均分', cat: '餐飲' },
  { id: 'e4', date: '3/13（六）', title: '環球影城門票', cur: JPY, amount: 43200, payer: 'm1', n: 5, mode: '份數', cat: '門票' },
  { id: 'e1', date: '3/12（五）', title: '一蘭拉麵', cur: JPY, amount: 4800, payer: 'm1', n: 4, mode: '均分', cat: '餐飲', bot: true },
  { id: 'e2', date: '3/12（五）', title: 'JR Pass 代購', cur: TWD, amount: 9600, payer: 'm2', n: 4, mode: '均分', cat: '交通' },
];

const TRANSFERS: Record<string, { from: string; to: string; amount: number }[]> = {
  JPY: [
    { from: 'm2', to: 'm1', amount: 14007 },
    { from: 'm4', to: 'm1', amount: 9840 },
    { from: 'm5', to: 'm1', amount: 8640 },
    { from: 'm3', to: 'm1', amount: 1506 },
  ],
  TWD: [
    { from: 'm3', to: 'm1', amount: 4900 },
    { from: 'm4', to: 'm1', amount: 2400 },
  ],
};

const STYLES = `
@media (max-width: 719px) { .xp-wide-only { display: none; } }
.xp-shell { min-height: 100%; background: var(--color-background); }
.xp-inner { padding: 8px 16px 120px; max-width: 760px; margin: 0 auto; }
.xp-cols { display: block; }
@media (min-width: 1024px) {
  .xp-cols[data-cols="2"] { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; max-width: 1100px; }
  .xp-cols[data-cols="2"] .xp-side { position: sticky; top: 72px; align-self: start; }
}
.xp-h { display: flex; align-items: baseline; justify-content: space-between; margin: 20px 0 8px; }
.xp-h h2 { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.xp-h a, .xp-link { color: var(--color-accent-text); font-size: var(--font-size-callout); text-decoration: none; background: none; border: 0; cursor: pointer; padding: 0; }
.xp-group { background: var(--color-secondary); border-radius: var(--radius-lg); overflow: hidden; }
.xp-row { display: flex; align-items: center; gap: 12px; padding: 12px 16px; min-height: 44px; border-top: 1px solid var(--color-border); }
.xp-row:first-child { border-top: 0; }
.xp-row-main { flex: 1; min-width: 0; }
.xp-row-title { font-size: var(--font-size-body); }
.xp-sub { font-size: var(--font-size-footnote); color: var(--color-muted); }
.xp-amt { font-variant-numeric: tabular-nums; font-size: var(--font-size-body); white-space: nowrap; }
.xp-big { font-size: var(--font-size-title3); font-weight: 700; font-variant-numeric: tabular-nums; }
.xp-av { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; flex: none;
  background: var(--color-accent-subtle); color: var(--color-accent-text); font-weight: 600; font-size: 14px; }
.xp-av[data-linked="false"] { background: var(--color-background); border: 1px solid var(--color-border); color: var(--color-muted); }
.xp-cat { width: 36px; height: 36px; border-radius: var(--radius-md); background: var(--color-tertiary); display: grid; place-items: center; font-size: 12px; color: var(--color-muted); flex: none; }
.xp-date { font-size: var(--font-size-footnote); color: var(--color-muted); margin: 14px 4px 6px; }
.xp-seg { display: flex; background: var(--color-tertiary); border-radius: 10px; padding: 2px; margin-bottom: 8px; }
.xp-seg button { flex: 1; border: 0; background: transparent; padding: 8px; border-radius: 8px; font: inherit; font-size: var(--font-size-callout); color: var(--color-foreground); }
.xp-seg button[aria-pressed="true"] { background: var(--color-background); font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.xp-cur { font-size: var(--font-size-footnote); color: var(--color-muted); padding: 10px 16px 0; }
.xp-note { display: flex; gap: 8px; padding: 12px; background: var(--color-tertiary); border-radius: var(--radius-lg); font-size: var(--font-size-footnote); line-height: 1.5; }
.xp-btn { min-height: 36px; padding: 0 14px; border-radius: var(--radius-full); border: 0; background: transparent; color: var(--color-accent-text); font: inherit; font-weight: 600; cursor: pointer; }
.xp-chip { display: inline-flex; align-items: center; min-height: 36px; padding: 0 14px; border-radius: var(--radius-full); border: 1px solid var(--color-border); margin: 0 6px 6px 0; font-size: var(--font-size-callout); background: var(--color-background); }
.xp-chip[aria-pressed="true"] { background: var(--color-accent-subtle); border-color: var(--color-accent); color: var(--color-accent-text); font-weight: 600; }
.xp-field { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; min-height: 44px; border-top: 1px solid var(--color-border); }
.xp-field:first-child { border-top: 0; }
.xp-input { min-width: 84px; text-align: right; padding: 6px 10px; background: var(--color-tertiary); border-radius: var(--radius-md); font-variant-numeric: tabular-nums; }
.xp-check { width: 22px; height: 22px; border-radius: 50%; background: var(--color-accent); color: #fff; display: grid; place-items: center; font-size: 13px; flex: none; }
.xp-check[data-on="false"] { background: transparent; border: 1.5px solid var(--color-border-control); }
.xp-op { padding: 8px 16px 40px; }
.xp-op-page { max-width: 640px; margin: 0 auto; }
.xp-side-pane { height: 100%; overflow: auto; background: var(--color-background); }
.xp-switch { position: fixed; left: 50%; transform: translateX(-50%); bottom: 96px; z-index: 9999;
  display: flex; align-items: center; gap: 4px; padding: 6px 10px; border-radius: 999px; background: #7a1fa2; color: #fff; font: 600 12px/1.2 system-ui; box-shadow: 0 4px 16px rgba(0,0,0,.25); white-space: nowrap; max-width: calc(100vw - 16px); }
.xp-switch button, .xp-switch select { background: transparent; color: #fff; border: 0; font: inherit; cursor: pointer; }
.xp-switch option { color: #000; }
@media (min-width: 720px) { .xp-switch { bottom: 16px; } }
.xp-conf { padding: 16px; }
.xp-conf h3 { margin: 2px 0 10px; font-size: var(--font-size-headline); }
.xp-kind { font-size: var(--font-size-caption); color: var(--color-muted); }
.xp-kind[data-danger="true"] { color: var(--color-destructive); }
.xp-vs { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.xp-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; flex-wrap: wrap; }
.xp-tonal { min-height: 40px; padding: 0 16px; border-radius: var(--radius-full); border: 0; background: var(--color-accent-subtle); color: var(--color-accent-text); font: inherit; font-weight: 600; }
`;

function Av({ id, size = 32 }: { id: string; size?: number }) {
  const x = m(id);
  return <span className="xp-av" data-linked={String(x.linked)} style={{ width: size, height: size }}>{x.initial}</span>;
}

function TransferList({ onRepay }: { onRepay: () => void }) {
  return (
    <div className="xp-group">
      {Object.entries(TRANSFERS).map(([code, list]) => (
        <div key={code}>
          <div className="xp-cur">{code === 'JPY' ? '日圓（JPY）' : '新台幣（TWD）'}</div>
          {list.map((t) => (
            <div className="xp-row" key={code + t.from}>
              <Av id={t.from} />
              <div className="xp-row-main">
                <div className="xp-row-title">{m(t.from).name} → {m(t.to).name}</div>
                <div className="xp-big">{fmt(code === 'JPY' ? JPY : TWD, t.amount)}</div>
              </div>
              <button className="xp-btn" onClick={onRepay}>記還款</button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function ExpenseList({ selected }: { selected?: string }) {
  let last = '';
  return (
    <>
      {EXPENSES.map((e) => {
        const header = e.date !== last ? <div className="xp-date">{e.date}</div> : null;
        last = e.date;
        return (
          <div key={e.id}>
            {header}
            <div className="xp-group" style={selected === e.id ? { outline: '2px solid var(--color-accent)' } : undefined}>
              <div className="xp-row">
                <span className="xp-cat">{e.cat}</span>
                <div className="xp-row-main">
                  <div className="xp-row-title">{e.title}{e.bot ? ' 🤖' : ''}</div>
                  <div className="xp-sub">{m(e.payer).name}付 · {e.n} 人{e.mode}</div>
                </div>
                <span className="xp-amt">{fmt(e.cur, e.amount)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}

function SettlementBlock({ onRepay, merged, setMerged }: { onRepay: () => void; merged: boolean; setMerged: (v: boolean) => void }) {
  return (
    <>
      <div className="xp-seg" role="group" aria-label="結算方式">
        <button aria-pressed={!merged} onClick={() => setMerged(false)}>各幣別分開</button>
        <button aria-pressed={merged} onClick={() => setMerged(true)}>合併成台幣</button>
      </div>
      {merged ? (
        <div className="xp-group">
          {[{ from: 'm4', a: 8966 }, { from: 'm3', a: 5216 }, { from: 'm5', a: 1814 }].map((t) => (
            <div className="xp-row" key={t.from}>
              <Av id={t.from} />
              <div className="xp-row-main"><div className="xp-row-title">{m(t.from).name} → 阿明</div><div className="xp-big">{fmt(TWD, t.a)}</div></div>
              <button className="xp-btn" onClick={onRepay}>記還款</button>
            </div>
          ))}
          <div className="xp-cur" style={{ paddingBottom: 12 }}>匯率 1 JPY = 0.21 TWD（行程上的約定匯率）</div>
        </div>
      ) : <TransferList onRepay={onRepay} />}
    </>
  );
}

function ExpenseForm() {
  const rows = [['m1', '1,200'], ['m2', '1,200'], ['m3', '1,200'], ['m4', '1,200'], ['m5', '']];
  return (
    <div className="xp-op">
      <div className="xp-group">
        <div className="xp-field"><div><div className="xp-sub">金額</div><div className="xp-big" style={{ fontSize: 28 }}>¥4,800</div></div><span className="xp-chip">JPY ▾</span></div>
        <div className="xp-field"><span>名稱</span><span className="xp-sub">一蘭拉麵</span></div>
        <div className="xp-field"><span>付款人</span><span className="xp-sub">阿明（你） ⌃⌄</span></div>
      </div>
      <div className="xp-h"><h2 style={{ fontSize: 'var(--font-size-headline)' }}>怎麼分</h2></div>
      <div>{['均分', '指定金額', '百分比', '份數'].map((x, i) => <span key={x} className="xp-chip" aria-pressed={i === 0}>{x}</span>)}</div>
      <div className="xp-group">
        {rows.map(([id = '', v]) => (
          <div className="xp-field" key={id}>
            <span className="xp-check" data-on={String(!!v)}>{v ? '✓' : ''}</span>
            <span style={{ flex: 1 }}>{m(id!).name}</span>
            <span className="xp-sub">{v ? `¥${v}` : '不參與'}</span>
          </div>
        ))}
        <div className="xp-field"><span className="xp-sub">✓ 4 人均分，每人 ¥1,200</span></div>
      </div>
      <div className="xp-group" style={{ marginTop: 16 }}>
        <div className="xp-field"><span>日期</span><span className="xp-sub">3/12（五）</span></div>
        <div className="xp-field" style={{ display: 'block' }}><div style={{ marginBottom: 8 }}>分類</div>{['餐飲', '交通', '住宿', '門票', '購物', '其他'].map((x, i) => <span key={x} className="xp-chip" aria-pressed={i === 0}>{x}</span>)}</div>
        <div className="xp-field"><span>備註</span><span className="xp-sub">選填</span></div>
      </div>
    </div>
  );
}

function RepayForm() {
  return (
    <div className="xp-op">
      <div className="xp-note"><span>ⓘ</span><span>已依結算建議帶入，可以改金額或幣別。</span></div>
      <div className="xp-group" style={{ marginTop: 12 }}>
        <div className="xp-field" style={{ justifyContent: 'space-around' }}>
          <div style={{ textAlign: 'center' }}><Av id="m2" size={44} /><div>小美</div><div className="xp-sub">付錢的人</div></div>
          <span>→</span>
          <div style={{ textAlign: 'center' }}><Av id="m1" size={44} /><div>阿明</div><div className="xp-sub">收錢的人</div></div>
        </div>
        <div className="xp-field"><span className="xp-big" style={{ fontSize: 28 }}>¥14,007</span><span className="xp-chip">JPY ▾</span></div>
        <div className="xp-field"><span>日期</span><span className="xp-sub">3/14（日）</span></div>
        <div className="xp-field"><span>備註</span><span className="xp-sub">選填</span></div>
      </div>
      <p className="xp-sub" style={{ marginTop: 8 }}>用台幣還日圓的債也可以記；但「各幣別分開」的結算不會互抵，要切到「合併」才看得出來。</p>
    </div>
  );
}

function MembersOp() {
  return (
    <div className="xp-op">
      <div className="xp-group">
        {MEMBERS.map((x) => (
          <div className="xp-row" key={x.id}>
            <Av id={x.id} />
            <div className="xp-row-main"><div className="xp-row-title">{x.name}</div><div className="xp-sub">{x.linked ? '已對應帳號' : '只有名字'}{x.id === 'm5' ? ' · 新支出不預設包含' : ''}</div></div>
            <Icon name="chevron-right" />
          </div>
        ))}
      </div>
      <p className="xp-sub">行程的 owner 與旅伴會自動加入。沒有帳號的同行者可以只用名字新增。</p>
    </div>
  );
}

function ConflictPage() {
  return (
    <div className="xp-op xp-op-page">
      <p className="xp-sub">這些離線時的變更跟雲端版本不一致，請逐筆處理。</p>
      <div className="xp-group"><div className="xp-conf">
        <div className="xp-kind">雙方都改到 · 支出</div><h3>居酒屋續攤</h3>
        <div className="xp-sub" style={{ marginBottom: 6 }}>金額與分攤（一起選）</div>
        <div className="xp-vs">
          <div><div className="xp-sub">你的</div><div>¥12,500</div><div>3 人均分</div></div>
          <div><div className="xp-sub">小美的</div><div>¥13,200</div><div>指定金額</div></div>
        </div>
        <div className="xp-sub" style={{ marginTop: 8 }}>名稱、分類只有你改到，已自動合併。</div>
        <div className="xp-actions"><button className="xp-tonal">用小美的</button><button className="xp-tonal">保留你的</button></div>
      </div></div>
      <div className="xp-group" style={{ marginTop: 12 }}><div className="xp-conf">
        <div className="xp-kind" data-danger="true">被拒絕、請修正 · 支出</div><h3>藥妝店</h3>
        <div><div className="xp-sub">你離線時記的</div><div>₩38,000 · 大雄付 · 4 人均分</div></div>
        <p style={{ margin: '8px 0 0' }}>幣別「韓元」已被移出旅行幣別，這筆沒有存進去。修正後再送出，或放棄這筆。</p>
        <div className="xp-actions"><button className="xp-tonal">放棄這筆</button><button className="xp-tonal">修正後送出</button></div>
      </div></div>
      <div className="xp-group" style={{ marginTop: 12 }}><div className="xp-conf">
        <div className="xp-kind">刪除與修改衝突 · 支出</div><h3>計程車</h3>
        <div className="xp-vs"><div><div className="xp-sub">你的</div><div>刪除這筆</div></div><div><div className="xp-sub">小美的</div><div>€12.50 → €18.40</div></div></div>
        <div className="xp-actions"><button className="xp-tonal">保留小美的</button><button className="xp-tonal">仍要刪除</button></div>
      </div></div>
    </div>
  );
}

const OP_TITLES: Record<string, string> = { expense: '記一筆支出', repay: '記一筆還款', members: '分帳成員', conflict: '同步衝突' };
const OP_BODY: Record<string, () => ReactElement> = { expense: ExpenseForm, repay: RepayForm, members: MembersOp, conflict: ConflictPage };

function useDesktop() {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
}

export default function ExpensePrototypePage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const variant = params.get('variant') ?? 'A';
  const op = params.get('op') ?? '';
  const merged = params.get('merged') === '1';
  const desktop = useDesktop();
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const openOp = (o: string) => set('op', o);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input,textarea,[contenteditable]')) return;
      const vs = ['A', 'B', 'C'];
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const i = vs.indexOf(variant);
        set('variant', vs[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3] ?? 'A');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const actions = (
    <div style={{ display: 'flex', gap: 8 }}>
      <button className="tp-btn xp-wide-only" onClick={() => openOp('members')}>成員</button>
      <button className="tp-btn tp-btn-primary" onClick={() => openOp('expense')} aria-label="記一筆支出">＋<span className="xp-wide-only"> 記一筆</span></button>
    </div>
  );
  const title = <span>關西賞櫻 5 天 <span style={{ color: 'var(--color-muted)', fontSize: '0.7em' }}>▾</span></span>;

  const settlement = <SettlementBlock onRepay={() => openOp('repay')} merged={merged} setMerged={(v) => set('merged', v ? '1' : '')} />;

  let body: ReactElement;
  if (variant === 'B') {
    body = (
      <div className="xp-cols" data-cols={desktop && op && op !== 'conflict' ? '1' : '2'}>
        <div><div className="xp-h"><h2>支出</h2><span className="xp-sub">5 筆 · ¥60,500 ＋ NT$27,600</span></div><ExpenseList /></div>
        <div className="xp-side"><div className="xp-h"><h2>結算</h2><button className="xp-link">明細</button></div>{settlement}</div>
      </div>
    );
  } else if (variant === 'C') {
    body = <><div className="xp-h"><h2>支出</h2><span className="xp-sub">5 筆</span></div><ExpenseList selected="e1" /></>;
  } else {
    body = <><div className="xp-h"><h2>結算</h2><button className="xp-link">明細</button></div>{settlement}<div className="xp-h"><h2>支出</h2><span className="xp-sub">5 筆</span></div><ExpenseList /></>;
  }

  const OpBody = op ? OP_BODY[op] : null;
  // 操作頁：≥1024 開右欄（衝突待處理除外，它是全頁）；<1024 取代主區。
  const opInPane = desktop && !!OpBody && op !== 'conflict';
  const opReplacesMain = !!OpBody && !opInPane;

  const main = opReplacesMain ? (
    <div className="xp-shell" data-testid="expense-proto">
      <TitleBar title={OP_TITLES[op]} back={() => set('op', '')} backLabel="分帳" backLabelVisible account={<AccountCircle />} actions={op !== 'members' && op !== 'conflict' ? <button className="tp-btn tp-btn-primary">儲存</button> : undefined} />
      <OpBody />
    </div>
  ) : (
    <div className="xp-shell" data-testid="expense-proto">
      <TitleBar title={title} actions={actions} account={<AccountCircle />} />
      <div className="xp-inner" style={variant === 'B' && desktop && !op ? { maxWidth: 1100 } : undefined}>{body}</div>
    </div>
  );

  let sheet: ReactElement | undefined;
  if (opInPane && OpBody) {
    sheet = (
      <div className="xp-side-pane">
        <StackPanelHeader title={OP_TITLES[op]} onClose={() => set('op', '')} primaryAction={op !== 'members' ? <button className="tp-btn tp-btn-primary">儲存</button> : undefined} />
        <OpBody />
      </div>
    );
  } else if (variant === 'C' && desktop) {
    sheet = (
      <div className="xp-side-pane">
        <StackPanelHeader title="結算" onClose={() => navigate('/expense?variant=A')} />
        <div className="xp-op">{settlement}</div>
      </div>
    );
  }

  return (
    <>
      <style>{STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} sheet={sheet} bottomNav={<GlobalBottomNav authed />} />
      {params.get('sw') !== '0' && <div className="xp-switch" aria-label="原型切換器">
        <button onClick={() => set('variant', { A: 'C', B: 'A', C: 'B' }[variant] ?? 'A')}>‹</button>
        <span>版面 {variant}{{ A: ' 單欄', B: ' 雙欄', C: ' 右欄結算' }[variant]}</span>
        <button onClick={() => set('variant', { A: 'B', B: 'C', C: 'A' }[variant] ?? 'A')}>›</button>
        <select value={op} onChange={(e) => set('op', e.target.value)} aria-label="操作頁">
          <option value="">（無操作頁）</option>
          {Object.entries(OP_TITLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>}
    </>
  );
}
