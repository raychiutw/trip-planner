import { useId, useState, type ReactNode } from 'react';
import { MemberAvatar } from './ExpenseDetail';
import { FormGroup, FormRow } from '../form/FormRows';
import AlertPanel from '../shared/AlertPanel';
import BrandHero from '../shared/BrandHero';
import Icon from '../shared/Icon';
import { visibleMembers } from '../../lib/expense/expenseDraft';
import { dateLabel, memberName, nameWithMe } from '../../lib/expense/ledgerView';
import { formatAmount, formatMoney } from '../../lib/expense/money';
import { myPosition, mySpending, totalSpend, transfersFor, type CurrencyTransfer } from '../../lib/expense/settlementView';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger, LedgerRepayment } from '../../lib/expense/types';
import type { Settlement } from '../../lib/splitCore';

export type RepayHandler = (transfer: CurrencyTransfer) => void;

interface SettlementProps {
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  settlement: Settlement;
}

function isAllSettled(settlement: Settlement): boolean {
  return settlement.byCurrency.length > 0 && settlement.byCurrency.every((c) => c.settled);
}

function RepayButton({ transfer, ledger, currencies, onRepay }: { transfer: CurrencyTransfer; ledger: ExpenseLedger; currencies: readonly CatalogCurrency[]; onRepay: RepayHandler }) {
  const label = `記還款：${nameWithMe(ledger, transfer.fromId)}付給${nameWithMe(ledger, transfer.toId)} ${formatMoney(transfer.amount, transfer.currency, currencies)}`;
  return <button type="button" className="tp-btn tp-btn-inline" aria-label={label} onClick={() => onRepay(transfer)} data-testid="expense-transfer-repay">記還款</button>;
}

function TransferRows({ transfers, ledger, currencies, onRepay }: { transfers: readonly CurrencyTransfer[]; ledger: ExpenseLedger; currencies: readonly CatalogCurrency[]; onRepay?: RepayHandler }) {
  return transfers.map((t) => {
    const money = formatMoney(t.amount, t.currency, currencies);
    const label = <span className="tp-xp-strong">{nameWithMe(ledger, t.fromId)} → {nameWithMe(ledger, t.toId)}</span>;
    const key = `${t.currency}:${t.fromId}:${t.toId}`;
    return onRepay
      ? <FormRow key={key} testId="expense-transfer" label={label} detail={money} accessory={<RepayButton transfer={t} ledger={ledger} currencies={currencies} onRepay={onRepay} />} />
      : <FormRow key={key} testId="expense-transfer" label={label} value={money} />;
  });
}

function heroTitle({ ledger, currencies, settlement }: SettlementProps): string {
  if (ledger.myMemberId === null) {
    const totals = totalSpend(ledger).map((t) => formatMoney(t.amount, t.currency, currencies));
    return totals.length > 0 ? `總支出 ${totals.join(' + ')}` : '還沒有要結算的帳';
  }
  if (ledger.expenses.length === 0 && ledger.repayments.length === 0) return '還沒有要結算的帳';
  const open = myPosition(ledger, settlement).byCurrency.filter((p) => p.net !== 0);
  if (open.length === 0) return '已結清';
  return `你${open.map((p) => `${p.net > 0 ? '應收' : '應付'} ${formatMoney(Math.abs(p.net), p.currency, currencies)}`).join('、')}`;
}

const HERO = { titleLevel: 2 as const, eyebrow: '結算' };

export function ExpenseHero({ ledger, currencies, settlement }: SettlementProps) {
  const money = (n: number, code: string) => formatMoney(n, code, currencies);
  const totals = totalSpend(ledger);
  const counts = [`${visibleMembers(ledger).length} 人`, `${ledger.expenses.length} 筆`];
  const hero = { ...HERO, testId: 'expense-hero', eyebrowIcon: 'nav-split', title: heroTitle({ ledger, currencies, settlement }) };
  if (ledger.myMemberId === null) {
    return <BrandHero {...hero} subtitle={[...counts, ...(ledger.canWrite ? [] : ['你可以查看，但不能記帳'])].join(' · ')} />;
  }
  const position = myPosition(ledger, settlement);
  const multi = position.byCurrency.length > 1;
  const combined = position.combined && multi
    ? `合併成 ${position.combined.currency} 約 ${position.combined.net > 0 ? '應收' : position.combined.net < 0 ? '應付' : ''} ${money(Math.abs(position.combined.net), position.combined.currency)}`
    : null;
  const subtitle = [
    ...counts,
    ...(totals.length > 0 ? [`總支出 ${totals.map((t) => money(t.amount, t.currency)).join(' + ')}`] : []),
    ...(multi ? ['各幣別分開計算'] : []),
    ...(combined ? [combined] : []),
  ].join(' · ');
  const spending = mySpending(ledger);
  const fallback = spending[0]?.currency ?? ledger.settings.travelCurrencies[0] ?? ledger.settings.homeCurrency;
  const sum = (pick: 'paid' | 'share') => {
    const parts = spending.filter((s) => s[pick] !== 0).map((s) => money(s[pick], s.currency));
    return parts.length > 0 ? parts.join(' + ') : money(0, fallback);
  };
  return (
    <BrandHero
      {...hero}
      subtitle={subtitle}
      stats={[{ label: '我付了', value: sum('paid') }, { label: '我的份', value: sum('share') }]}
      statsLabel="我的收支"
    />
  );
}

export function HomeSummary({ ledger, currencies, settlement, onRepay }: SettlementProps & { onRepay?: RepayHandler }) {
  const me = ledger.myMemberId;
  const transfers = transfersFor(settlement, me);
  return (
    <FormGroup title={me === null ? '建議轉帳' : '跟你有關的轉帳'} testId="expense-summary">
      {transfers.length === 0 && <FormRow label="目前沒有需要的轉帳" accessory={<span className="tp-xp-ok" aria-hidden="true"><Icon name="check" /></span>} />}
      {me === null ? <TransferRows transfers={transfers} ledger={ledger} currencies={currencies} /> : transfers.map((t) => {
        const money = formatMoney(t.amount, t.currency, currencies);
        return (
          <FormRow
            key={`${t.currency}:${t.fromId}:${t.toId}`}
            testId="expense-transfer"
            leading={<span className="tp-xp-pair" aria-hidden="true"><MemberAvatar ledger={ledger} id={t.fromId} /><Icon name="chevron-right" /><MemberAvatar ledger={ledger} id={t.toId} /></span>}
            label={<span className="tp-xp-strong">{t.fromId === me ? `付給${memberName(ledger, t.toId)}` : `${memberName(ledger, t.fromId)}付給你`}</span>}
            detail={money}
            accessory={onRepay && <RepayButton transfer={t} ledger={ledger} currencies={currencies} onRepay={onRepay} />}
          />
        );
      })}
    </FormGroup>
  );
}

function Section({ title, action, children, testId }: { title: string; action?: ReactNode; children: ReactNode; testId?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-testid={testId}>
      <div className="tp-xp-h"><h2 id={id}>{title}</h2>{action}</div>
      {children}
    </section>
  );
}

export interface SettlementSettingsPatch {
  settlementCurrency: string | null;
  rates: Record<string, string>;
}

export type SaveSettlementSettings = (patch: SettlementSettingsPatch) => Promise<string | null>;

const RATE = /^(0|[1-9]\d{0,11})(?:\.(\d{1,8}))?$/;

export function rateValid(text: string): boolean {
  const m = RATE.exec(text.trim());
  return !!m && Number(text) > 0;
}

function currencyTitle(code: string, currencies: readonly CatalogCurrency[]): string {
  const name = currencies.find((c) => c.code === code)?.name;
  return name ? `${name} ${code}` : code;
}

function RatesForm({ ledger, currencies, save }: {
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  save: SaveSettlementSettings;
}) {
  const { settings } = ledger;
  const options = [...settings.travelCurrencies, settings.homeCurrency].filter((c, i, all) => all.indexOf(c) === i);
  const [target, setTarget] = useState(settings.settlementCurrency ?? settings.homeCurrency);
  const [rates, setRates] = useState<Record<string, string>>(settings.rates);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needed = options.filter((code) => code !== target);
  const name = (code: string) => currencies.find((c) => c.code === code)?.name ?? code;
  const filled = needed.filter((code) => (rates[code] ?? '').trim() !== '');
  const invalid = filled.filter((code) => !rateValid(rates[code]!));
  const submit = async () => {
    if (invalid.length > 0 || saving) return;
    const next: Record<string, string> = {};
    for (const [code, value] of Object.entries(rates)) {
      if (code !== target && options.includes(code) && value.trim() !== '' && rateValid(value)) next[code] = value.trim();
    }
    setSaving(true);
    setError(null);
    const message = await save({ settlementCurrency: target, rates: next });
    setSaving(false);
    setError(message);
  };
  return (
    <form className="tp-xp-group" onSubmit={(e) => { e.preventDefault(); void submit(); }} data-testid="settle-rates">
      <div className="tp-xp-field">
        <span className="tp-xp-label">結算幣別</span>
        <select className="tp-xp-pop" aria-label="結算幣別" value={target} onChange={(e) => setTarget(e.target.value)} data-testid="settle-target">
          {options.map((code) => <option key={code} value={code}>{name(code)}</option>)}
        </select>
      </div>
      {needed.map((code) => (
        <div className="tp-xp-field" key={code}>
          <label htmlFor={`tp-xp-rate-${code}`}>1 {name(code)} =</label>
          <input id={`tp-xp-rate-${code}`} className="tp-xp-num" inputMode="decimal" placeholder="匯率" autoComplete="off"
            aria-label={`1 ${name(code)} 換多少${name(target)}`} aria-invalid={invalid.includes(code) ? true : undefined}
            value={rates[code] ?? ''} onChange={(e) => setRates({ ...rates, [code]: e.target.value })} data-testid={`settle-rate-${code}`} />
          <span className="tp-xp-sub">{name(target)}</span>
        </div>
      ))}
      {invalid.length > 0 && <p className="tp-xp-field tp-xp-error" style={{ margin: 0 }}>匯率要是大於 0 的數字，最多 8 位小數</p>}
      {error && <p className="tp-xp-field tp-xp-error" role="status" style={{ margin: 0 }}>{error}</p>}
      <div className="tp-xp-field" style={{ justifyContent: 'flex-end' }}>
        <button type="submit" className="tp-btn tp-btn-primary" disabled={invalid.length > 0 || saving} data-testid="settle-rates-save">{saving ? '儲存中…' : '儲存匯率'}</button>
      </div>
    </form>
  );
}

function RatesSummary({ ledger, currencies }: { ledger: ExpenseLedger; currencies: readonly CatalogCurrency[] }) {
  const { settlementCurrency, rates } = ledger.settings;
  const name = (code: string) => currencies.find((c) => c.code === code)?.name ?? code;
  if (!settlementCurrency) return <p className="tp-xp-sub" style={{ margin: '0 4px' }}>這趟行程還沒設定合併結算。</p>;
  return (
    <ul className="tp-xp-group tp-xp-list" data-testid="settle-rates-summary">
      <li className="tp-xp-field"><span className="tp-xp-label">結算幣別</span><span>{name(settlementCurrency)}</span></li>
      {Object.entries(rates).filter(([code]) => code !== settlementCurrency).map(([code, rate]) => (
        <li className="tp-xp-field" key={code}>1 {name(code)} = {rate} {name(settlementCurrency)}</li>
      ))}
    </ul>
  );
}

function ConfirmCurrenciesFirst() {
  return (
    <div className="tp-xp-group" data-testid="settle-confirm-currencies">
      <p className="tp-xp-field tp-xp-sub" style={{ margin: 0 }}>這趟行程還沒確認旅行幣別，確認後才能設定結算幣別與匯率。</p>
    </div>
  );
}

export function CurrencySettingsView({ ledger, currencies, section, saveSettings }: {
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  section: ReactNode;
  saveSettings?: SaveSettlementSettings;
}) {
  const unconfirmed = ledger.settings.version === 0;
  return (
    <div className="tp-xp-op" data-testid="expense-currencies">
      {section ? <div className="tp-xp-group tp-xp-currency">{section}</div> : <p className="tp-xp-sub" style={{ margin: '0 4px' }}>幣別設定需要連線才能載入。</p>}
      <Section title="匯率與合併結算">
        {unconfirmed
          ? <ConfirmCurrenciesFirst />
          : saveSettings
            ? <RatesForm key={`${ledger.settings.settlementCurrency ?? ''}:${JSON.stringify(ledger.settings.rates)}:${ledger.settings.travelCurrencies.join(',')}`} ledger={ledger} currencies={currencies} save={saveSettings} />
            : <RatesSummary ledger={ledger} currencies={currencies} />}
      </Section>
    </div>
  );
}

function netText(net: number, amount: string): string {
  if (net === 0) return '0';
  return `${net > 0 ? '應收' : '應付'} ${amount}`;
}

function RepaymentHistory({ ledger, currencies, note, onOpen }: { ledger: ExpenseLedger; currencies: readonly CatalogCurrency[]; note?: string; onOpen?: (id: string) => void }) {
  const row = (r: LedgerRepayment) => (
    <FormRow
      key={r.id}
      testId="settle-repayment"
      label={<span className="tp-xp-strong">{nameWithMe(ledger, r.fromId)} → {nameWithMe(ledger, r.toId)}</span>}
      detail={[dateLabel(r.date), r.note, r.version === 0 ? '未同步' : null].filter(Boolean).join(' · ')}
      value={formatMoney(r.amount, r.currency, currencies)}
      onPress={onOpen && r.version > 0 ? () => onOpen(r.id) : undefined}
    />
  );
  return (
    <FormGroup title="還款紀錄" note={note}>
      {ledger.repayments.length > 0 ? ledger.repayments.map(row) : <FormRow label={<span className="tp-xp-muted">還沒有還款</span>} />}
    </FormGroup>
  );
}

export function SettlementView({ ledger, currencies, settlement, canWrite, onRepay, onOpenRepayment, onOpenCurrencies }: SettlementProps & {
  canWrite: boolean;
  onRepay?: RepayHandler;
  onOpenRepayment?: (id: string) => void;
  onOpenCurrencies: () => void;
}) {
  const { settings } = ledger;
  const [mode, setMode] = useState<'separate' | 'combined'>(settings.settlementCurrency ? 'combined' : 'separate');
  const nameOf = (code: string) => currencies.find((c) => c.code === code)?.name ?? code;
  const used = settlement.byCurrency;
  const target = settings.settlementCurrency;
  const allSettled = isAllSettled(settlement);
  const onlyHome = used.length === 1 && used[0]!.currency === (target ?? settings.homeCurrency);
  const missing = target ? settlement.missingRates : used.map((c) => c.currency).filter((code) => code !== settings.homeCurrency);
  const shown = new Set(visibleMembers(ledger).map((m) => m.id));

  let alert: ReactNode = null;
  if (!allSettled && used.length > 0 && (mode === 'combined' || (target && missing.length > 0))) {
    if (settings.version === 0) {
      alert = <AlertPanel variant="info" icon="nav-split" title={canWrite ? '先確認旅行幣別，才能合併結算。' : '這趟行程還沒設定合併結算。'} actionLabel={canWrite ? '確認幣別' : undefined} onAction={onOpenCurrencies} />;
    } else if (!target && !canWrite && !onlyHome) {
      alert = <AlertPanel variant="info" icon="nav-split" title="這趟行程還沒設定合併結算。" />;
    } else if (missing.length > 0 && !onlyHome) {
      alert = <AlertPanel variant="info" icon="nav-split" title={`還缺${missing.map(nameOf).join('、')}的匯率，補上後才能合併結算。`} actionLabel={canWrite ? '填匯率' : undefined} onAction={onOpenCurrencies} />;
    }
  }

  const separate = (
    <>
      {used.map((c, i) => {
        const amount = (n: number) => formatAmount(n, c.currency, currencies);
        const active = (b: (typeof c.balances)[number]) => !!(b.paid || b.owed || b.sent || b.received);
        return (
          <FormGroup
            key={c.currency}
            testId={`settle-card-${c.currency}`}
            title={used.length > 1 ? currencyTitle(c.currency, currencies) : '每個人'}
            note={used.length === 1 ? `單位是${nameOf(c.currency)}。各幣別分開計算，不同幣別不會互抵。` : i === used.length - 1 ? '各幣別分開計算，不同幣別不會互抵。' : undefined}
          >
            {c.balances.filter((b) => active(b) || (used.length === 1 && shown.has(b.memberId))).map((b) => (
              <FormRow
                key={b.memberId}
                testId={`settle-balance-${b.memberId}`}
                label={<span className="tp-xp-strong">{nameWithMe(ledger, b.memberId)}</span>}
                detail={active(b)
                  ? [`已付 ${amount(b.paid)}`, `應付 ${amount(b.owed)}`, b.sent ? `已還 ${amount(b.sent)}` : null, b.received ? `收到 ${amount(b.received)}` : null].filter(Boolean).join(' · ')
                  : '沒有參與支出'}
                value={netText(b.net, amount(b.net))}
              />
            ))}
          </FormGroup>
        );
      })}
      <SuggestedTransfers transfers={transfersFor(settlement, null)} ledger={ledger} currencies={currencies} onRepay={onRepay} />
    </>
  );

  const { combined } = settlement;
  const merged = combined ? (
    <>
      <FormGroup title="每個人" testId="settle-card-combined" note={`合併成${nameOf(combined.currency)}。${onlyHome ? '目前只有一種幣別，結果和分開算相同。' : ''}`}>
        {combined.balances.filter((b) => shown.has(b.memberId) || b.net !== 0).map((b) => (
          <FormRow key={b.memberId} label={<span className="tp-xp-strong">{nameWithMe(ledger, b.memberId)}</span>} value={netText(b.net, formatAmount(b.net, combined.currency, currencies))} />
        ))}
      </FormGroup>
      <SuggestedTransfers transfers={combined.transfers.map((t) => ({ currency: combined.currency, ...t }))} ledger={ledger} currencies={currencies} onRepay={onRepay} />
    </>
  ) : onlyHome ? separate : null;

  return (
    <div className="tp-xp-op" data-testid="settle-view">
      {alert}
      <BrandHero
        {...HERO}
        testId="settle-hero"
        eyebrowIcon={allSettled ? 'check' : 'nav-split'}
        title={allSettled ? '已結清' : heroTitle({ ledger, currencies, settlement })}
        subtitle={`${ledger.expenses.length} 筆支出 · ${ledger.repayments.length} 筆還款`}
      />
      {!allSettled && used.length > 0 && (
        <>
          <div className="tp-segment" role="radiogroup" aria-label="結算方式">
            <button type="button" role="radio" aria-checked={mode === 'separate'} onClick={() => setMode('separate')} data-testid="settle-mode-separate">分開</button>
            <button type="button" role="radio" aria-checked={mode === 'combined'} onClick={() => setMode('combined')} data-testid="settle-mode-combined">合併</button>
          </div>
          {mode === 'separate' ? separate : merged}
        </>
      )}
      <RepaymentHistory ledger={ledger} currencies={currencies} onOpen={onOpenRepayment} note={allSettled ? '之後補記支出，結算會再出現。' : undefined} />
      <FormGroup><FormRow label="幣別與匯率" onPress={onOpenCurrencies} testId="settle-open-currencies" /></FormGroup>
    </div>
  );
}

function SuggestedTransfers({ transfers, ledger, currencies, onRepay }: { transfers: readonly CurrencyTransfer[]; ledger: ExpenseLedger; currencies: readonly CatalogCurrency[]; onRepay?: RepayHandler }) {
  if (transfers.length === 0) return null;
  return (
    <FormGroup title="建議轉帳" testId="settle-transfers">
      <TransferRows transfers={transfers} ledger={ledger} currencies={currencies} onRepay={onRepay} />
    </FormGroup>
  );
}
