import { FormCheckRow, FormGroup, FormRow } from '../form/FormRows';
import Icon from '../shared/Icon';
import { TripSelect } from '../TripSelect';
import type { CurrencyInfo } from '../../hooks/useCurrencies';
import { currencyLabel, type TripCurrencyFieldProps } from './TripCurrencyField';

const STYLES = `
.tp-currency-message { margin: 0 16px 16px; font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-muted); }
.tp-currency-message.is-error { color: var(--color-destructive); }
.tp-currency-confirm { margin-bottom: 22px; }
.tp-currency-default { display: inline-flex; color: var(--color-accent-text); }
.tp-currency-default .svg-icon { width: 20px; height: 20px; }
`;

function suggestedFirst(currencies: readonly CurrencyInfo[], travel: readonly string[], suggested: readonly string[]): CurrencyInfo[] {
  const rank = (code: string) => (travel.includes(code) || suggested.includes(code) ? 0 : 1);
  return [...currencies].sort((a, b) => rank(a.code) - rank(b.code));
}

/** 選旅行幣別的那一步：第一個是預設幣別，勾選就生效。 */
export default function TripCurrencyStep({ currencies, value, suggested, onChange, disabled = false, notice, error, onConfirm }: Omit<TripCurrencyFieldProps, 'rowClassName' | 'footnote'>) {
  const travel = value.travelCurrencies;
  const label = (code: string) => currencyLabel(code, currencies);
  const locked = !onChange || disabled;
  const update = (travelCurrencies: string[]) => onChange?.({ ...value, travelCurrencies });
  return (
    <div data-testid="trip-currency-field">
      <style>{STYLES}</style>
      {notice && <p className="tp-currency-message" role="status">{notice}</p>}
      {error && <p className="tp-currency-message is-error" role="alert" data-testid="trip-currency-error">{error}</p>}
      {onConfirm && <button type="button" className="tp-currency-confirm tp-btn tp-btn-block" onClick={onConfirm} disabled={disabled}>確認幣別</button>}
      <FormGroup title="預設幣別" note="記支出時會先帶入第一個幣別。" testId="trip-currency-travel">
        {travel.length === 0 && <FormRow label="未設定（用本國幣別記帳）" />}
        {travel.map((code, index) => (
          <FormRow
            key={code}
            testId={`trip-currency-travel-${code}`}
            label={label(code)}
            detail={suggested.includes(code) ? '依國家建議' : undefined}
            accessory={index === 0
              ? <span className="tp-currency-default" role="img" aria-label="預設"><Icon name="check" /></span>
              : onChange && <button type="button" className="tp-btn tp-btn-inline" disabled={disabled} aria-label={`設為預設：${label(code)}`} onClick={() => update([code, ...travel.filter((c) => c !== code)])}>設為預設</button>}
          />
        ))}
      </FormGroup>
      <FormGroup title="本國幣別" note="沒有旅行幣別時用它記帳。" testId="trip-currency-home">
        <FormRow
          label="幣別"
          accessory={(
            <TripSelect<string>
              value={value.homeCurrency}
              ariaLabel="本國幣別"
              disabled={locked}
              onChange={(code) => onChange?.({ homeCurrency: code, travelCurrencies: travel.filter((c) => c !== code) })}
              options={currencies.map((c) => ({ value: c.code, label: label(c.code) }))}
            />
          )}
        />
      </FormGroup>
      <FormGroup title="可以使用的幣別" note="勾選就生效。匯率與合併結算在分帳「⋯」選單的「幣別與匯率」設定。" testId="trip-currency-options">
        {suggestedFirst(currencies.filter((c) => c.code !== value.homeCurrency), travel, suggested).map((c) => (
          <FormCheckRow
            key={c.code}
            label={label(c.code)}
            checked={travel.includes(c.code)}
            disabled={locked}
            onChange={(checked) => update(checked ? [...travel, c.code] : travel.filter((code) => code !== c.code))}
            testId={`trip-currency-option-${c.code}`}
          />
        ))}
      </FormGroup>
    </div>
  );
}
