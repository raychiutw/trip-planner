import { useState, type ReactNode } from 'react';
import Icon from '../shared/Icon';
import { TripSelect } from '../TripSelect';
import type { CurrencyInfo } from '../../hooks/useCurrencies';
import type { CurrencyDraft } from '../../lib/tripCurrencies';

const STYLES = `
.tp-trip-currency-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin: 4px 0 6px; font-size: var(--font-size-footnote); color: var(--color-muted);
}
.tp-trip-currency-list { display: flex; flex-direction: column; gap: 6px; margin: 0 0 8px; padding: 0; list-style: none; }
.tp-trip-currency-row {
  display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px;
  padding: 8px 12px; min-height: 44px;
  border-radius: var(--radius-md);
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  font-size: var(--font-size-footnote);
}
.tp-trip-currency-sub { display: block; font-size: var(--font-size-caption2); color: var(--color-muted); }
.tp-trip-currency-tag { font-size: var(--font-size-caption2); color: var(--color-muted); }
.tp-trip-currency-tools { display: flex; align-items: center; gap: 2px; }
.tp-trip-currency-tool {
  border: none; background: transparent; color: var(--color-muted);
  min-width: var(--spacing-tap-min); min-height: var(--spacing-tap-min);
  display: grid; place-items: center; cursor: pointer; border-radius: var(--radius-full);
}
.tp-trip-currency-tool:disabled { opacity: 0.4; cursor: not-allowed; }
.tp-trip-currency-tool.is-remove:hover:not(:disabled) { color: var(--color-destructive); }
.tp-trip-currency-text-btn {
  border: none; background: transparent; padding: 0; font: inherit;
  font-size: var(--font-size-footnote); color: var(--color-accent-deep);
  min-width: var(--spacing-tap-min); min-height: var(--spacing-tap-min); cursor: pointer;
}
.tp-trip-currency-text-btn:disabled { color: var(--color-muted); cursor: not-allowed; }
.tp-trip-currency-empty { margin: 0 0 8px; font-size: var(--font-size-footnote); color: var(--color-muted); }
.tp-trip-currency-note { margin: 0 0 8px; font-size: var(--font-size-footnote); color: var(--color-muted); }
.tp-trip-currency-note.is-error { color: var(--color-destructive); }
.tp-trip-currency-confirm {
  margin-top: 8px; min-height: var(--spacing-tap-min); padding: 0 16px;
  border: none; border-radius: var(--radius-full);
  background: var(--color-accent-fill); color: var(--color-accent-foreground);
  font: inherit; font-size: var(--font-size-footnote); font-weight: 600; cursor: pointer;
}
.tp-trip-currency-confirm:disabled { opacity: 0.5; cursor: not-allowed; }
`;

export function currencyLabel(code: string, currencies: readonly CurrencyInfo[]): string {
  const name = currencies.find((c) => c.code === code)?.name;
  return name ? `${name} ${code}` : code;
}

interface TripCurrencyFieldProps {
  rowClassName: string;
  currencies: readonly CurrencyInfo[];
  value: CurrencyDraft;
  suggested: readonly string[];
  onChange?: (next: CurrencyDraft) => void;
  disabled?: boolean;
  notice?: ReactNode;
  error?: string | null;
  onConfirm?: () => void;
  footnote?: string;
}

export default function TripCurrencyField({ rowClassName, currencies, value, suggested, onChange, disabled = false, notice, error, onConfirm, footnote }: TripCurrencyFieldProps) {
  const [editingOn, setEditing] = useState(false);
  const editable = !!onChange;
  const travel = value.travelCurrencies;
  const editing = editingOn && travel.length > 0;
  const label = (code: string) => currencyLabel(code, currencies);
  const update = (travelCurrencies: string[]) => onChange?.({ ...value, travelCurrencies });
  const move = (from: number, to: number) => {
    const next = [...travel];
    const [code] = next.splice(from, 1);
    next.splice(to, 0, code!);
    update(next);
  };
  const addable = currencies.filter((c) => c.code !== value.homeCurrency && !travel.includes(c.code));

  return (
    <div className={rowClassName} data-testid="trip-currency-field" role="group" aria-labelledby="trip-currency-label">
      <style>{STYLES}</style>
      <label id="trip-currency-label">幣別</label>
      {notice && <p className="tp-trip-currency-note" role="status">{notice}</p>}
      {error && <p className="tp-trip-currency-note is-error" role="alert" data-testid="trip-currency-error">{error}</p>}
      <div className="tp-trip-currency-head">
        <span id="trip-currency-travel-label">旅行幣別</span>
        {editable && travel.length > 0 && (
          <button type="button" className="tp-trip-currency-text-btn" aria-pressed={editing} disabled={disabled} onClick={() => setEditing((e) => !e)}>
            {editing ? '完成' : '編輯'}
          </button>
        )}
      </div>
      {travel.length === 0 ? (
        <p className="tp-trip-currency-empty">未設定（用本國幣別記帳）</p>
      ) : (
        <ul className="tp-trip-currency-list" aria-labelledby="trip-currency-travel-label">
          {travel.map((code, index) => (
            <li key={code} className="tp-trip-currency-row" data-code={code}>
              <span>
                {label(code)}
                {suggested.includes(code) && <span className="tp-trip-currency-sub">依國家建議</span>}
              </span>
              {editable && editing ? (
                <span className="tp-trip-currency-tools">
                  <button type="button" className="tp-trip-currency-tool" disabled={disabled || index === 0} onClick={() => move(index, index - 1)} aria-label={`上移：${label(code)}`}>
                    <Icon name="chevron-up" />
                  </button>
                  <button type="button" className="tp-trip-currency-tool" disabled={disabled || index === travel.length - 1} onClick={() => move(index, index + 1)} aria-label={`下移：${label(code)}`}>
                    <Icon name="chevron-down" />
                  </button>
                  <button type="button" className="tp-trip-currency-tool is-remove" disabled={disabled} onClick={() => update(travel.filter((c) => c !== code))} aria-label={`移除幣別：${label(code)}`}>
                    <Icon name="x-mark" />
                  </button>
                </span>
              ) : (
                index === 0 && <span className="tp-trip-currency-tag">預設</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && !editing && addable.length > 0 && (
        <div data-testid="trip-currency-add">
          <TripSelect<string>
            value=""
            placeholder="新增幣別"
            ariaLabel="新增幣別"
            disabled={disabled}
            onChange={(code) => update([...travel, code])}
            options={addable.map((c) => ({ value: c.code, label: label(c.code) }))}
          />
        </div>
      )}
      <div className="tp-trip-currency-head">
        <span>本國幣別</span>
      </div>
      <div data-testid="trip-currency-home">
        <TripSelect<string>
          value={value.homeCurrency}
          ariaLabel="本國幣別"
          disabled={!editable || disabled}
          onChange={(code) => onChange?.({ homeCurrency: code, travelCurrencies: travel.filter((c) => c !== code) })}
          options={currencies.map((c) => ({ value: c.code, label: label(c.code) }))}
        />
      </div>
      {footnote && <p className="tp-trip-currency-note" style={{ marginTop: 8 }}>{footnote}</p>}
      {onConfirm && (
        <button type="button" className="tp-trip-currency-confirm" onClick={onConfirm} disabled={disabled}>
          確認幣別
        </button>
      )}
    </div>
  );
}
