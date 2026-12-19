/**
 * PROTOTYPE（#1828）：Web 分帳頁原型，第二輪（依 Apple HIG iOS／macOS 慣例調整）。
 * 丟棄式程式碼，只在 prototype/1828-expense-ui 分支。
 *
 * 首頁採 owner 選的 C「我的收支」。桌機主區兩欄：左邊帳本（macOS 表格），右邊我的收支與轉帳。
 * 桌機依 macOS 慣例（owner 2026-12-20 拍板）：新增支出、新增還款、編輯支出用 sheet（模態，按鈕在右下）；
 * 支出明細、分帳成員開在右欄（inspector）。
 *
 * 網址參數：
 *   ?op=expense|repay|edit|members|detail|conflict   操作頁（≥1024 開在右欄，<1024 取代主區）
 *   &sel=e3   桌機選取的支出列（op=detail 時看它的明細）
 *   &ctx=e3   在那一列打開右鍵選單（截圖用）
 * 快捷鍵：⌘N 新增支出、Esc 關閉右欄。不打 API、全是假資料。
 */
import { useEffect, type ReactElement } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  { id: 'e5', date: '3/14（日）', title: '民宿三晚', cur: TWD, amount: 18000, payer: 'm1', n: 4, mode: '指定金額', cat: '住宿', mine: 4500 },
  { id: 'e3', date: '3/13（六）', title: '居酒屋續攤', cur: JPY, amount: 12500, payer: 'm3', n: 3, mode: '均分', cat: '餐飲', mine: 4167 },
  { id: 'e4', date: '3/13（六）', title: '環球影城門票', cur: JPY, amount: 43200, payer: 'm1', n: 5, mode: '份數', cat: '門票', mine: 14400 },
  { id: 'e1', date: '3/12（五）', title: '一蘭拉麵', cur: JPY, amount: 4800, payer: 'm1', n: 4, mode: '均分', cat: '餐飲', bot: true, mine: 1200 },
  { id: 'e2', date: '3/12（五）', title: 'JR Pass 代購', cur: TWD, amount: 9600, payer: 'm2', n: 4, mode: '均分', cat: '交通', mine: 2400 },
];

const MY_TRANSFERS = [
  { from: 'm2', to: 'm1', cur: JPY, amount: 14007 },
  { from: 'm4', to: 'm1', cur: JPY, amount: 9840 },
  { from: 'm5', to: 'm1', cur: JPY, amount: 8640 },
  { from: 'm3', to: 'm1', cur: TWD, amount: 4900 },
];

const STYLES = `
@media (max-width: 719px) { .xp-wide-only { display: none; } }
.xp-shell { min-height: 100%; background: var(--color-background); }
.xp-inner { padding: 8px 16px 120px; max-width: 760px; margin: 0 auto; }
@media (min-width: 1024px) {
  .xp-inner[data-desk="true"] { max-width: 1180px; display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 28px; align-items: start; }
  .xp-inner[data-desk="true"] .xp-aside { position: sticky; top: 72px; }
}
.xp-h { display: flex; align-items: baseline; justify-content: space-between; margin: 20px 0 8px; }
.xp-h h2 { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.xp-link { color: var(--color-accent-text); font-size: var(--font-size-callout); text-decoration: none; background: none; border: 0; cursor: pointer; padding: 0; font-family: inherit; }
.xp-group { background: var(--color-secondary); border-radius: var(--radius-lg); overflow: hidden; }
.xp-row { display: flex; align-items: center; gap: 12px; padding: 10px 16px; min-height: 44px; border-top: 1px solid var(--color-border); }
.xp-row:first-child { border-top: 0; }
.xp-row-main { flex: 1; min-width: 0; }
.xp-sub { font-size: var(--font-size-footnote); color: var(--color-muted); }
.xp-amt { font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
.xp-big { font-size: var(--font-size-title3); font-weight: 700; font-variant-numeric: tabular-nums; }
.xp-pos { color: var(--color-success, #248A3D); }
.xp-av { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; flex: none;
  background: var(--color-accent-subtle); color: var(--color-accent-text); font-weight: 600; font-size: 14px; }
.xp-av[data-linked="false"] { background: var(--color-background); border: 1px solid var(--color-border); color: var(--color-muted); }
.xp-date { font-size: var(--font-size-footnote); color: var(--color-muted); margin: 14px 4px 6px; }
.xp-seg { display: flex; background: var(--color-tertiary); border-radius: 9px; padding: 2px; }
.xp-seg button { flex: 1; border: 0; background: transparent; padding: 6px 8px; border-radius: 7px; font: inherit; font-size: var(--font-size-callout); color: var(--color-foreground); cursor: pointer; }
.xp-seg button[aria-pressed="true"] { background: var(--color-background); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.12); }
.xp-field { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 16px; min-height: 44px; border-top: 1px solid var(--color-border); }
.xp-field:first-child { border-top: 0; }
.xp-field label { flex: 1; }
.xp-pop { appearance: none; -webkit-appearance: none; border: 0; background: transparent url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='14' viewBox='0 0 10 14'%3E%3Cpath d='M1 5l4-4 4 4M1 9l4 4 4-4' fill='none' stroke='%23946a44' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 4px center;
  padding: 6px 20px 6px 6px; font: inherit; color: var(--color-accent-text); text-align: right; cursor: pointer; border-radius: 6px; }
.xp-pop:hover { background-color: var(--color-tertiary); }
.xp-dateinput { border: 0; background: var(--color-tertiary); border-radius: 6px; padding: 6px 10px; font: inherit; color: var(--color-foreground); }
.xp-text { width: 160px; text-align: right; padding: 6px 4px; border: 0; background: transparent; font: inherit; color: var(--color-foreground); }
.xp-amount { flex: 1; min-width: 0; border: 0; background: transparent; font: inherit; font-size: 30px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--color-foreground); }
.xp-check { width: 22px; height: 22px; accent-color: var(--color-accent); }
.xp-op { padding: 8px 16px 24px; display: flex; flex-direction: column; gap: 14px; }
.xp-op-page { max-width: 640px; margin: 0 auto; width: 100%; box-sizing: border-box; }
.xp-side-pane { height: 100%; display: flex; flex-direction: column; background: var(--color-background); }
.xp-side-pane > .xp-scroll { flex: 1; overflow: auto; }
.xp-footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--color-border); background: var(--color-background); }
.xp-footer .tp-btn { min-width: 80px; }
.xp-kbd { font-size: var(--font-size-caption); color: var(--color-muted); margin-right: auto; align-self: center; }
.xp-sec { font-size: var(--font-size-footnote); color: var(--color-muted); margin: 0 4px -8px; }
.xp-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: var(--font-size-callout); }
.xp-table th { white-space: nowrap; text-align: left; font-weight: 600; font-size: var(--font-size-footnote); color: var(--color-muted); padding: 6px 10px; border-bottom: 1px solid var(--color-border); background: var(--color-background); }
.xp-table th.r, .xp-table td.r { text-align: right; }
.xp-narrow .xp-opt { display: none; }
.xp-table td { padding: 8px 10px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.xp-table tbody tr:nth-child(even) td { background: var(--color-secondary); }
.xp-table tbody tr { cursor: default; }
.xp-table tbody tr:hover td { background: var(--color-tertiary); }
.xp-table tbody tr[aria-selected="true"] td { background: var(--color-accent); color: #fff; }
.xp-table tbody tr[aria-selected="true"] .xp-sub { color: rgba(255,255,255,.85); }
.xp-table td:first-child { border-radius: 6px 0 0 6px; } .xp-table td:last-child { border-radius: 0 6px 6px 0; }
.xp-ctx { position: absolute; z-index: 50; min-width: 200px; padding: 5px; border-radius: 10px; background: color-mix(in srgb, var(--color-background) 88%, transparent);
  backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); box-shadow: 0 8px 30px rgba(0,0,0,.18), 0 0 0 .5px rgba(0,0,0,.15); font-size: var(--font-size-callout); }
.xp-ctx button { display: flex; width: 100%; justify-content: space-between; gap: 24px; border: 0; background: transparent; padding: 4px 10px; border-radius: 5px; font: inherit; color: var(--color-foreground); text-align: left; }
.xp-ctx button:hover, .xp-ctx button[data-hl="true"] { background: var(--color-accent); color: #fff; }
.xp-ctx hr { border: 0; border-top: 1px solid var(--color-border); margin: 4px 6px; }
.xp-ctx .k { color: var(--color-muted); }
.xp-ctx [data-danger="true"] { color: var(--color-destructive); }
.xp-conf { padding: 16px; }
.xp-conf h3 { margin: 2px 0 10px; font-size: var(--font-size-headline); }
.xp-kind { font-size: var(--font-size-caption); color: var(--color-muted); }
.xp-kind[data-danger="true"] { color: var(--color-destructive); }
.xp-vs { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.xp-choice { display: flex; gap: 8px; align-items: flex-start; padding: 10px; border-radius: 10px; background: var(--color-background); }
.xp-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; flex-wrap: wrap; }
.xp-mac-backdrop { position: fixed; inset: 0; z-index: 400; background: rgba(0,0,0,.18); display: flex; justify-content: center; align-items: flex-start; padding-top: 72px; }
.xp-mac-sheet { width: 520px; max-height: calc(100vh - 104px); display: flex; flex-direction: column; background: var(--color-background); border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0,0,0,.28), 0 0 0 .5px rgba(0,0,0,.2); overflow: hidden; }
.xp-mac-title { margin: 0; padding: 18px 20px 4px; font-size: var(--font-size-headline); font-weight: 700; }
.xp-mac-body { flex: 1; overflow: auto; }
.xp-mac-sheet .xp-footer { border-top: 0; }
.xp-destructive { color: var(--color-destructive); background: none; border: 0; font: inherit; padding: 0; cursor: pointer; }
`;

function Av({ id, size = 32 }: { id: string; size?: number }) {
  const x = m(id);
  return <span className="xp-av" data-linked={String(x.linked)} style={{ width: size, height: size }} aria-hidden="true">{x.initial}</span>;
}

function MySummary() {
  return (
    <div className="xp-group" style={{ padding: 16 }}>
      <div className="xp-sub">你目前</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginTop: 6 }}><span>應收</span><span className="xp-big xp-pos">¥33,993</span></div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}><span>應收</span><span className="xp-big xp-pos">NT$9,100</span></div>
      <div className="xp-sub" style={{ marginTop: 6 }}>各幣別分開計算 · 合併成台幣約 +NT$16,239</div>
    </div>
  );
}

function MyTransfers({ onRepay }: { onRepay: () => void }) {
  return (
    <div className="xp-group">
      {MY_TRANSFERS.map((t) => (
        <div className="xp-row" key={t.from + t.cur.code}>
          <Av id={t.from} />
          <div className="xp-row-main">
            <div>{m(t.from).name} → {m(t.to).name}</div>
            <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmt(t.cur, t.amount)}</div>
          </div>
          <button className="xp-link" onClick={onRepay}>記還款</button>
        </div>
      ))}
    </div>
  );
}

/** 手機／平板：iOS 清單，依日期分組，右側是你的份。 */
function ExpenseList({ onOpen }: { onOpen: (id: string) => void }) {
  let last = '';
  return (
    <>
      {EXPENSES.map((e) => {
        const header = e.date !== last ? <div className="xp-date">{e.date}</div> : null;
        last = e.date;
        return (
          <div key={e.id}>
            {header}
            <div className="xp-group">
              <button className="xp-row" style={{ width: '100%', border: 0, background: 'none', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }} onClick={() => onOpen(e.id)}>
                <div className="xp-row-main">
                  <div>{e.title}{e.bot ? <span className="xp-sub"> · Bot</span> : null}</div>
                  <div className="xp-sub">{m(e.payer).name}付 · {e.n} 人{e.mode}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="xp-amt">{fmt(e.cur, e.amount)}</div>
                  <div className="xp-sub xp-amt">{e.payer === 'm1' ? <span className="xp-pos">你借出 {fmt(e.cur, e.amount - e.mine)}</span> : `你的份 ${fmt(e.cur, e.mine)}`}</div>
                </div>
                <Icon name="chevron-right" />
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** 桌機：macOS 表格。單擊選取（右欄顯示明細），右鍵出情境選單。 */
function ExpenseTable({ sel, ctx, narrow, onSelect, onCtx }: { sel: string; ctx: string; narrow: boolean; onSelect: (id: string) => void; onCtx: (id: string) => void }) {
  return (
    <div style={{ position: 'relative', overflowX: 'auto' }} className={narrow ? 'xp-narrow' : undefined}>
      <table className="xp-table" aria-label="帳本">
        <thead><tr><th className="xp-opt">日期</th><th>名稱</th><th>付款人</th><th className="xp-opt">分攤</th><th className="r">金額</th><th className="r">你的份</th></tr></thead>
        <tbody>
          {EXPENSES.map((e) => (
            <tr key={e.id} aria-selected={sel === e.id} tabIndex={0} onClick={() => onSelect(e.id)} onContextMenu={(ev) => { ev.preventDefault(); onCtx(e.id); }}>
              <td className="xp-opt">{e.date}</td>
              <td>{e.title}{e.bot ? <span className="xp-sub"> · Bot</span> : null}</td>
              <td>{m(e.payer).name}</td>
              <td className="xp-opt">{e.n} 人{e.mode}</td>
              <td className="r">{fmt(e.cur, e.amount)}</td>
              <td className="r">{e.payer === 'm1' ? `借出 ${fmt(e.cur, e.amount - e.mine)}` : fmt(e.cur, e.mine)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {ctx && (
        <div className="xp-ctx" role="menu" style={{ top: 30 + 36 * (EXPENSES.findIndex((e) => e.id === ctx) + 1), left: 180 }}>
          <button role="menuitem" data-hl="true"><span>打開明細</span></button>
          <button role="menuitem"><span>編輯…</span><span className="k">⌘E</span></button>
          <button role="menuitem"><span>複製一筆</span><span className="k">⌘D</span></button>
          <hr />
          <button role="menuitem"><span>記一筆還款…</span></button>
          <hr />
          <button role="menuitem" data-danger="true"><span>刪除</span><span className="k">⌫</span></button>
        </div>
      )}
    </div>
  );
}

function Seg({ items, value }: { items: string[]; value: number }) {
  return (
    <div className="xp-seg" role="radiogroup" aria-label="分攤方式">
      {items.map((x, i) => <button key={x} role="radio" aria-checked={i === value} aria-pressed={i === value}>{x}</button>)}
    </div>
  );
}

function Pop({ label, options, value }: { label: string; options: string[]; value: string }) {
  return <select className="xp-pop" aria-label={label} defaultValue={value}>{options.map((o) => <option key={o}>{o}</option>)}</select>;
}

function ExpenseForm() {
  const rows: [string, boolean, string][] = [['m1', true, '¥1,200'], ['m2', true, '¥1,200'], ['m3', true, '¥1,200'], ['m4', true, '¥1,200'], ['m5', false, '不參與']];
  return (
    <div className="xp-op">
      <div className="xp-group">
        <div className="xp-field"><input className="xp-amount" aria-label="金額" defaultValue="¥4,800" inputMode="decimal" /><Pop label="幣別" options={['JPY', 'TWD']} value="JPY" /></div>
        <div className="xp-field"><label htmlFor="xp-name">名稱</label><input id="xp-name" className="xp-text" defaultValue="一蘭拉麵" /></div>
        <div className="xp-field"><span>付款人</span><Pop label="付款人" options={MEMBERS.map((x) => (x.id === 'm1' ? `${x.name}（你）` : x.name))} value="阿明（你）" /></div>
      </div>
      <Seg items={['均分', '金額', '比例', '份數']} value={0} />
      <div className="xp-group">
        {rows.map(([id, on, v]) => (
          <label className="xp-field" key={id} style={{ cursor: 'pointer' }}>
            <input type="checkbox" className="xp-check" defaultChecked={on} />
            <span style={{ flex: 1 }}>{m(id).name}{id === 'm1' ? '（你）' : ''}</span>
            <span className="xp-sub xp-amt">{v}</span>
          </label>
        ))}
        <div className="xp-field"><span className="xp-sub">4 人均分，每人 ¥1,200</span></div>
      </div>
      <div className="xp-group">
        <div className="xp-field"><span>日期</span><input type="date" className="xp-dateinput" defaultValue="2027-03-12" aria-label="日期" /></div>
        <div className="xp-field"><span>分類</span><Pop label="分類" options={['餐飲', '交通', '住宿', '門票', '購物', '其他']} value="餐飲" /></div>
        <div className="xp-field"><label htmlFor="xp-note">備註</label><input id="xp-note" className="xp-text" placeholder="選填" /></div>
      </div>
    </div>
  );
}

function RepayForm() {
  return (
    <div className="xp-op">
      <div className="xp-sub">已依結算建議帶入，可以改金額或幣別。</div>
      <div className="xp-group">
        <div className="xp-field"><span>付錢的人</span><Pop label="付錢的人" options={MEMBERS.map((x) => x.name)} value="小美" /></div>
        <div className="xp-field"><span>收錢的人</span><Pop label="收錢的人" options={MEMBERS.map((x) => x.name)} value="阿明" /></div>
      </div>
      <div className="xp-group">
        <div className="xp-field"><input className="xp-amount" aria-label="金額" defaultValue="¥14,007" /><Pop label="幣別" options={['JPY', 'TWD']} value="JPY" /></div>
        <div className="xp-field"><span>日期</span><input type="date" className="xp-dateinput" defaultValue="2027-03-14" aria-label="日期" /></div>
        <div className="xp-field"><label htmlFor="xp-rnote">備註</label><input id="xp-rnote" className="xp-text" placeholder="選填" /></div>
      </div>
      <div className="xp-sub">用台幣還日圓的債也可以記；但「各幣別分開」的結算不會互抵，要切到「合併」才看得出來。</div>
    </div>
  );
}

function DetailView({ id }: { id: string }) {
  const e = EXPENSES.find((x) => x.id === id) ?? EXPENSES[1]!;
  return (
    <div className="xp-op">
      <div>
        <div style={{ fontSize: 'var(--font-size-title3)', fontWeight: 700 }}>{e.title}</div>
        <div style={{ fontSize: 30, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmt(e.cur, e.amount)}</div>
        <div className="xp-sub">{e.cat} · {e.date}</div>
      </div>
      <div className="xp-group"><div className="xp-row"><Av id={e.payer} size={28} /><div className="xp-row-main">{m(e.payer).name} 付了</div><span className="xp-amt">{fmt(e.cur, e.amount)}</span></div></div>
      <div className="xp-sec">{e.n} 人{e.mode}</div>
      <div className="xp-group">
        {MEMBERS.slice(0, e.n).map((x) => (
          <div className="xp-row" key={x.id}><Av id={x.id} size={28} /><div className="xp-row-main">{x.name}</div><span className="xp-amt">{fmt(e.cur, Math.round(e.amount / e.n))}</span></div>
        ))}
      </div>
      <div className="xp-sub">大雄記錄 · 3/13 22:41<br />小美最後修改 · 3/14 09:02</div>
      <div className="xp-group"><div className="xp-row"><button className="xp-destructive">刪除支出</button></div></div>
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
            <div className="xp-row-main"><div>{x.name}</div><div className="xp-sub">{x.linked ? '已對應帳號' : '只有名字'}{x.id === 'm5' ? ' · 新支出不預設包含' : ''}</div></div>
            <Icon name="chevron-right" />
          </div>
        ))}
      </div>
      <div className="xp-sub">行程的 owner 與旅伴會自動加入。沒有帳號的同行者可以只用名字新增。</div>
    </div>
  );
}

function ConflictPage() {
  return (
    <div className="xp-op xp-op-page">
      <div className="xp-sub">這些離線時的變更跟雲端版本不一致。每筆選一個版本，選好後按「完成」。</div>
      <div className="xp-group"><div className="xp-conf">
        <div className="xp-kind">雙方都改到 · 支出</div><h3>居酒屋續攤</h3>
        <div className="xp-sub" style={{ marginBottom: 6 }}>金額與分攤（一起選）</div>
        <div className="xp-vs" role="radiogroup" aria-label="選一個版本">
          <label className="xp-choice"><input type="radio" name="c1" defaultChecked /><span><span className="xp-sub">你的</span><br />¥12,500<br />3 人均分</span></label>
          <label className="xp-choice"><input type="radio" name="c1" /><span><span className="xp-sub">小美的</span><br />¥13,200<br />指定金額</span></label>
        </div>
        <div className="xp-sub" style={{ marginTop: 8 }}>名稱、分類只有你改到，已自動合併。</div>
      </div></div>
      <div className="xp-group"><div className="xp-conf">
        <div className="xp-kind" data-danger="true">被拒絕、請修正 · 支出</div><h3>藥妝店</h3>
        <div><div className="xp-sub">你離線時記的</div><div>₩38,000 · 大雄付 · 4 人均分</div></div>
        <p style={{ margin: '8px 0 0' }}>幣別「韓元」已被移出旅行幣別，這筆沒有存進去。修正後再送出，或捨棄這筆。</p>
        <div className="xp-actions"><button className="tp-btn">捨棄</button><button className="tp-btn">修正…</button></div>
      </div></div>
      <div className="xp-group"><div className="xp-conf">
        <div className="xp-kind">刪除與修改衝突 · 支出</div><h3>計程車</h3>
        <div className="xp-vs" role="radiogroup" aria-label="選一個版本">
          <label className="xp-choice"><input type="radio" name="c3" /><span><span className="xp-sub">你的</span><br />刪除這筆</span></label>
          <label className="xp-choice"><input type="radio" name="c3" defaultChecked /><span><span className="xp-sub">小美的</span><br />€12.50 → €18.40</span></label>
        </div>
      </div></div>
    </div>
  );
}

const MODAL_OPS = ['expense', 'repay', 'edit'];
const OP_TITLES: Record<string, string> = { edit: '編輯支出', expense: '新增支出', repay: '新增還款', members: '分帳成員', detail: '支出明細', conflict: '同步衝突' };
const OP_BODY: Record<string, (p: { sel: string }) => ReactElement> = {
  expense: () => <ExpenseForm />, edit: () => <ExpenseForm />, repay: () => <RepayForm />, members: () => <MembersOp />, detail: ({ sel }) => <DetailView id={sel} />, conflict: () => <ConflictPage />,
};
// 表單的確認鈕。明細的「編輯」、成員的「新增」放在標題列。
const OP_SUBMIT: Record<string, string> = { edit: '完成', expense: '加入', repay: '加入', conflict: '完成' };

function useDesktop() {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
}

export default function ExpensePrototypePage() {
  const [params, setParams] = useSearchParams();
  const op = params.get('op') ?? '';
  const sel = params.get('sel') ?? (op === 'detail' ? 'e3' : '');
  const ctx = params.get('ctx') ?? '';
  const desktop = useDesktop();
  const set = (kv: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(kv)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, { replace: true });
  };

  // macOS 慣例：⌘N 新增、Esc 關閉右欄。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); set({ op: 'expense', ctx: '' }); }
      if (e.key === 'Escape') set({ op: '', ctx: '' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const actions = (
    <div style={{ display: 'flex', gap: 8 }}>
      <button className="tp-btn xp-wide-only" onClick={() => set({ op: 'members' })}>成員</button>
      <button className="tp-btn tp-btn-primary" onClick={() => set({ op: 'expense' })} aria-label="新增支出" title="新增支出（⌘N）">＋<span className="xp-wide-only"> 新增支出</span></button>
    </div>
  );
  const title = <span>關西賞櫻 5 天 <span style={{ color: 'var(--color-muted)', fontSize: '0.7em' }}>⌄</span></span>;

  const aside = (
    <div className="xp-aside">
      <div className="xp-h" style={{ marginTop: desktop ? 20 : 8 }}><h2>我的收支</h2></div>
      <MySummary />
      <div className="xp-h"><h2>跟你有關的轉帳</h2><button className="xp-link">全部結算</button></div>
      <MyTransfers onRepay={() => set({ op: 'repay' })} />
    </div>
  );
  // macOS 慣例：新增／編輯一筆用 sheet（模態，附在視窗上）；看明細、管成員用右欄（inspector）。
  const modalOp = desktop && MODAL_OPS.includes(op);
  // 右欄打開時主區變窄：帳本表格獨佔一欄，我的收支移到下方。
  const paneOpen = desktop && !!op && op !== 'conflict' && !modalOp;
  const body = desktop ? (
    <div className="xp-inner" data-desk={String(!paneOpen)}>
      <div>
        <div className="xp-h"><h2>帳本</h2><span className="xp-sub">5 筆 · ¥60,500 ＋ NT$27,600</span></div>
        <ExpenseTable sel={sel} ctx={ctx} narrow={paneOpen} onSelect={(id) => set({ sel: id, op: 'detail', ctx: '' })} onCtx={(id) => set({ ctx: id, sel: id })} />
      </div>
      {aside}
    </div>
  ) : (
    <div className="xp-inner">{aside}<div className="xp-h"><h2>帳本</h2></div><ExpenseList onOpen={(id) => set({ op: 'detail', sel: id })} /></div>
  );

  const Body = op ? OP_BODY[op] : undefined;
  const opInPane = desktop && !!Body && op !== 'conflict' && !modalOp;
  const opReplacesMain = !!Body && !opInPane && !modalOp;
  const submit = OP_SUBMIT[op];
  const headerAction = op === 'detail' ? <button className="tp-btn" onClick={() => set({ op: 'edit' })}>編輯</button> : op === 'members' ? <button className="tp-btn">新增</button> : undefined;

  const main = opReplacesMain && Body ? (
    <div className="xp-shell" data-testid="expense-proto">
      <TitleBar title={OP_TITLES[op]} back={() => set({ op: '' })} backLabel="分帳" backLabelVisible account={<AccountCircle />}
        actions={submit ? <button className="tp-btn tp-btn-primary">{submit}</button> : headerAction} />
      <Body sel={sel} />
    </div>
  ) : (
    <div className="xp-shell" data-testid="expense-proto">
      <TitleBar title={title} actions={actions} account={<AccountCircle />} />
      {body}
    </div>
  );

  const sheet = opInPane && Body ? (
    <div className="xp-side-pane">
      <StackPanelHeader title={OP_TITLES[op]} onClose={() => set({ op: '' })} primaryAction={headerAction} />
      <div className="xp-scroll"><Body sel={sel} /></div>
      {submit && (
        <div className="xp-footer">
          <span className="xp-kbd">Esc 取消 · ↩ 加入</span>
          <button className="tp-btn" onClick={() => set({ op: '' })}>取消</button>
          <button className="tp-btn tp-btn-primary">{submit}</button>
        </div>
      )}
    </div>
  ) : undefined;

  return (
    <>
      <style>{STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} sheet={sheet} bottomNav={<GlobalBottomNav authed />} />
      {modalOp && Body && (
        <div className="xp-mac-backdrop" onClick={(e) => { if (e.target === e.currentTarget) set({ op: '' }); }}>
          <div className="xp-mac-sheet" role="dialog" aria-modal="true" aria-labelledby="xp-mac-title">
            <h2 id="xp-mac-title" className="xp-mac-title">{OP_TITLES[op]}</h2>
            <div className="xp-mac-body"><Body sel={sel} /></div>
            <div className="xp-footer">
              <button className="tp-btn" onClick={() => set({ op: '' })}>取消</button>
              <button className="tp-btn tp-btn-primary" autoFocus>{submit}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
