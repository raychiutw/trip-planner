import { useId, useState, type ReactNode } from 'react';
import { Avatar } from './ExpenseDetail';
import { dateLabel, memberName } from '../../lib/expense/ledgerView';
import { formatMoney } from '../../lib/expense/money';
import { myPosition, totalSpend, transfersFor, type CurrencyTransfer } from '../../lib/expense/settlementView';
import type { CatalogCurrency } from '../../lib/expense/currencyCatalog';
import type { ExpenseLedger } from '../../lib/expense/types';
import type { Settlement } from '../../lib/splitCore';

export type RepayHandler = (transfer: CurrencyTransfer) => void;

function Section({ title, action, children, testId }: { title: string; action?: ReactNode; children: ReactNode; testId?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-testid={testId}>
      <div className="tp-xp-h"><h2 id={id}>{title}</h2>{action}</div>
      {children}
    </section>
  );
}

export function nameWithMe(ledger: ExpenseLedger, id: string): string {
  return `${memberName(ledger, id)}${id === ledger.myMemberId ? '（你）' : ''}`;
}

export function TransferList({ transfers, ledger, currencies, onRepay, empty }: {
  transfers: readonly CurrencyTransfer[];
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  onRepay?: RepayHandler;
  empty: string;
}) {
  if (transfers.length === 0) return <div className="tp-xp-group"><p className="tp-xp-field tp-xp-sub" style={{ margin: 0 }}>{empty}</p></div>;
  const linked = (id: string) => !!ledger.members.find((m) => m.id === id)?.userId;
  return (
    <ul className="tp-xp-group tp-xp-list">
      {transfers.map((t) => {
        const money = formatMoney(t.amount, t.currency, currencies);
        const from = nameWithMe(ledger, t.fromId);
        const to = nameWithMe(ledger, t.toId);
        return (
          <li className="tp-xp-field" key={`${t.currency}:${t.fromId}:${t.toId}`} data-testid="expense-transfer">
            <Avatar name={memberName(ledger, t.fromId)} linked={linked(t.fromId)} />
            <span className="tp-xp-row-main">
              <span className="tp-xp-row-title" style={{ display: 'block' }}>{from} → {to}</span>
              <span className="tp-xp-amt" style={{ fontWeight: 600 }}>{money}</span>
            </span>
            {onRepay && (
              <button type="button" className="tp-xp-headbtn" aria-label={`記還款：${from}付給${to} ${money}`} onClick={() => onRepay(t)} data-testid="expense-transfer-repay">記還款</button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function HomeSummary({ ledger, currencies, settlement, onRepay, onSettle }: {
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  settlement: Settlement;
  onRepay?: RepayHandler;
  onSettle: () => void;
}) {
  const money = (n: number, code: string) => formatMoney(n, code, currencies);
  const settleLink = <button type="button" className="tp-xp-headbtn" onClick={onSettle} data-testid="expense-summary-settle">結算</button>;
  if (ledger.myMemberId === null) {
    const totals = totalSpend(ledger);
    return (
      <div className="tp-xp-aside" data-testid="expense-summary">
        <Section title="這趟總花費">
          <div className="tp-xp-group tp-xp-card">
            {totals.length === 0 ? <span className="tp-xp-sub">還沒有支出</span> : totals.map((t) => (
              <div key={t.currency} className="tp-xp-big tp-xp-amt">{money(t.amount, t.currency)}</div>
            ))}
          </div>
        </Section>
        <Section title="建議轉帳" action={settleLink}>
          <TransferList transfers={transfersFor(settlement, null)} ledger={ledger} currencies={currencies} empty="目前沒有需要的轉帳。" />
        </Section>
      </div>
    );
  }
  const position = myPosition(ledger, settlement);
  const open = position.byCurrency.filter((p) => p.net !== 0);
  return (
    <div className="tp-xp-aside" data-testid="expense-summary">
      <Section title="我的收支">
        <div className="tp-xp-group tp-xp-card">
          {open.length === 0 ? (
            <div className="tp-xp-big">已結清</div>
          ) : (
            <>
              <div className="tp-xp-sub">你目前</div>
              {open.map((p) => (
                <div key={p.currency} className="tp-xp-bal">
                  <span>{p.net > 0 ? '應收' : '應付'}</span>
                  <span className="tp-xp-big tp-xp-amt" data-sign={p.net > 0 ? 'pos' : 'neg'}>{money(Math.abs(p.net), p.currency)}</span>
                </div>
              ))}
              <div className="tp-xp-sub">
                {position.byCurrency.length > 1 ? '各幣別分開計算' : null}
                {position.combined && position.byCurrency.length > 1
                  ? ` · 合併成 ${position.combined.currency} 約 ${position.combined.net > 0 ? '應收' : position.combined.net < 0 ? '應付' : ''} ${money(Math.abs(position.combined.net), position.combined.currency)}`
                  : null}
              </div>
            </>
          )}
        </div>
      </Section>
      <Section title="跟你有關的轉帳" action={settleLink}>
        <TransferList transfers={transfersFor(settlement, ledger.myMemberId)} ledger={ledger} currencies={currencies} onRepay={onRepay} empty="沒有跟你有關的轉帳。" />
      </Section>
    </div>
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

function Card({ title, settled, children, testId }: { title: string; settled: boolean; children: ReactNode; testId?: string }) {
  const id = useId();
  return (
    <section className="tp-xp-group tp-xp-settle-card" aria-labelledby={id} data-testid={testId}>
      <div className="tp-xp-settle-head">
        <h3 id={id}>{title}</h3>
        {settled && <span className="tp-xp-badge">已結清</span>}
      </div>
      {children}
    </section>
  );
}

function RatesForm({ ledger, currencies, settlement, save, allCurrencies = false }: {
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  settlement: Settlement;
  save: SaveSettlementSettings;
  allCurrencies?: boolean;
}) {
  const { settings } = ledger;
  const options = [...settings.travelCurrencies, settings.homeCurrency].filter((c, i, all) => all.indexOf(c) === i);
  const [target, setTarget] = useState(settings.settlementCurrency ?? settings.homeCurrency);
  const [rates, setRates] = useState<Record<string, string>>(settings.rates);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needed = (allCurrencies ? options : settlement.byCurrency.map((c) => c.currency)).filter((code) => code !== target);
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

function ConfirmCurrenciesFirst({ onConfirm }: { onConfirm?: () => void }) {
  return (
    <div className="tp-xp-group" data-testid="settle-confirm-currencies">
      <p className="tp-xp-field tp-xp-sub" style={{ margin: 0 }}>這趟行程還沒確認旅行幣別，確認後才能設定結算幣別與匯率。</p>
      {onConfirm && (
        <div className="tp-xp-field" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="tp-btn tp-btn-primary" onClick={onConfirm} data-testid="settle-confirm-currencies-open">確認幣別</button>
        </div>
      )}
    </div>
  );
}

export function CurrencySettingsView({ ledger, currencies, settlement, section, saveSettings }: {
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  settlement: Settlement;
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
            ? <RatesForm key={`${ledger.settings.settlementCurrency ?? ''}:${JSON.stringify(ledger.settings.rates)}:${ledger.settings.travelCurrencies.join(',')}`} ledger={ledger} currencies={currencies} settlement={settlement} save={saveSettings} allCurrencies />
            : <RatesSummary ledger={ledger} currencies={currencies} />}
      </Section>
    </div>
  );
}

export function SettlementView({ ledger, currencies, settlement, onRepay, saveSettings, onConfirmCurrencies }: {
  ledger: ExpenseLedger;
  currencies: readonly CatalogCurrency[];
  settlement: Settlement;
  onRepay?: RepayHandler;
  saveSettings?: SaveSettlementSettings;
  onConfirmCurrencies?: () => void;
}) {
  const unconfirmed = ledger.settings.version === 0;
  const [mode, setMode] = useState<'separate' | 'combined'>(ledger.settings.settlementCurrency ? 'combined' : 'separate');
  const money = (n: number, code: string) => formatMoney(n, code, currencies);
  const target = ledger.settings.settlementCurrency;
  const missing = target
    ? settlement.missingRates
    : saveSettings && !unconfirmed ? settlement.byCurrency.map((c) => c.currency).filter((code) => code !== ledger.settings.homeCurrency) : [];
  return (
    <div className="tp-xp-op" data-testid="settle-view">
      <div className="tp-xp-seg" role="radiogroup" aria-label="結算方式">
        <button type="button" role="radio" aria-checked={mode === 'separate'} onClick={() => setMode('separate')} data-testid="settle-mode-separate">分開</button>
        <button type="button" role="radio" aria-checked={mode === 'combined'} onClick={() => setMode('combined')} data-testid="settle-mode-combined">合併</button>
      </div>
      {mode === 'separate' ? (
        settlement.byCurrency.length === 0 ? (
          <p className="tp-xp-sub" style={{ margin: '0 4px' }}>還沒有支出，記下支出後這裡會算出誰該付誰多少。</p>
        ) : (
          <>
            <p className="tp-xp-sub" style={{ margin: '0 4px' }}>各幣別分開計算，不同幣別的債不會互抵。</p>
            {settlement.byCurrency.map((c) => (
              <Card key={c.currency} title={currencyTitle(c.currency, currencies)} settled={c.settled} testId={`settle-card-${c.currency}`}>
                <ul className="tp-xp-list">
                  {c.balances.filter((b) => b.paid || b.owed || b.sent || b.received).map((b) => (
                    <li key={b.memberId} className="tp-xp-field" data-testid={`settle-balance-${b.memberId}`}>
                      <span className="tp-xp-row-main">
                        <span style={{ display: 'block' }}>{nameWithMe(ledger, b.memberId)}</span>
                        <span className="tp-xp-sub">已付 {money(b.paid, c.currency)} · 應付 {money(b.owed, c.currency)}{b.sent ? ` · 已還 ${money(b.sent, c.currency)}` : ''}{b.received ? ` · 收到 ${money(b.received, c.currency)}` : ''}</span>
                      </span>
                      <span className="tp-xp-amt" data-sign={b.net > 0 ? 'pos' : b.net < 0 ? 'neg' : 'zero'}>{b.net === 0 ? '0' : `${b.net > 0 ? '+' : ''}${money(b.net, c.currency)}`}</span>
                    </li>
                  ))}
                </ul>
                {!c.settled && (
                  <TransferList transfers={c.transfers.map((t) => ({ currency: c.currency, ...t }))} ledger={ledger} currencies={currencies} onRepay={onRepay} empty="" />
                )}
              </Card>
            ))}
          </>
        )
      ) : (
        <>
          {missing.length > 0 && (
            <p className="tp-xp-error" role="alert">還缺 {missing.map((code) => currencyTitle(code, currencies)).join('、')} 的匯率，補上後才能合併結算。</p>
          )}
          {!target && !saveSettings && <p className="tp-xp-sub" style={{ margin: '0 4px' }}>這趟行程還沒設定合併結算。</p>}
          {saveSettings && unconfirmed && <ConfirmCurrenciesFirst onConfirm={onConfirmCurrencies} />}
          {saveSettings && !unconfirmed && <RatesForm key={`${target ?? ''}:${JSON.stringify(ledger.settings.rates)}`} ledger={ledger} currencies={currencies} settlement={settlement} save={saveSettings} />}
          {settlement.combined && (
            <Card title={`合併成 ${currencyTitle(settlement.combined.currency, currencies)}`} settled={settlement.combined.settled} testId="settle-card-combined">
              <ul className="tp-xp-list">
                {settlement.combined.balances.filter((b) => b.net !== 0).map((b) => (
                  <li key={b.memberId} className="tp-xp-field">
                    <span className="tp-xp-row-main">{nameWithMe(ledger, b.memberId)}</span>
                    <span className="tp-xp-amt" data-sign={b.net > 0 ? 'pos' : 'neg'}>{`${b.net > 0 ? '+' : ''}${money(b.net, settlement.combined!.currency)}`}</span>
                  </li>
                ))}
              </ul>
              {!settlement.combined.settled && (
                <TransferList transfers={settlement.combined.transfers.map((t) => ({ currency: settlement.combined!.currency, ...t }))} ledger={ledger} currencies={currencies} onRepay={onRepay} empty="" />
              )}
            </Card>
          )}
        </>
      )}
      {ledger.repayments.length > 0 && (
        <Section title="還款紀錄">
          <ul className="tp-xp-group tp-xp-list">
            {ledger.repayments.map((r) => (
              <li key={r.id} className="tp-xp-field" data-testid="settle-repayment">
                <span className="tp-xp-row-main">
                  <span style={{ display: 'block' }}>{nameWithMe(ledger, r.fromId)} → {nameWithMe(ledger, r.toId)}</span>
                  <span className="tp-xp-sub">{dateLabel(r.date)}{r.note ? ` · ${r.note}` : ''}{r.version === 0 ? ' · 未同步' : ''}</span>
                </span>
                <span className="tp-xp-amt">{money(r.amount, r.currency)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
