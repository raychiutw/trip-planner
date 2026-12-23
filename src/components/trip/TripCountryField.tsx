import { useState } from 'react';
import Icon from '../shared/Icon';
import { countryName } from '../../lib/tripCountries';

const STYLES = `
.tp-trip-country-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
.tp-trip-country-row {
  display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px;
  padding: 8px 12px; min-height: 44px;
  border-radius: var(--radius-md);
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  font-size: var(--font-size-footnote);
}
.tp-trip-country-sub { display: block; font-size: var(--font-size-caption2); color: var(--color-muted); }
.tp-trip-country-remove {
  border: none; background: transparent; color: var(--color-muted);
  min-width: var(--spacing-tap-min); min-height: var(--spacing-tap-min);
  display: grid; place-items: center; cursor: pointer; border-radius: var(--radius-full);
}
.tp-trip-country-remove:hover { color: var(--color-destructive); }
.tp-trip-country-note { margin: 0 0 8px; font-size: var(--font-size-footnote); color: var(--color-muted); }
.tp-trip-country-pick {
  border: none; background: transparent; padding: 0; font: inherit;
  font-size: var(--font-size-footnote); color: var(--color-accent-deep);
  min-height: var(--spacing-tap-min); cursor: pointer;
}
.tp-trip-country-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.tp-trip-country-chip {
  border: 1px solid var(--color-border);
  background: var(--color-background);
  padding: 6px 12px;
  border-radius: var(--radius-full);
  font: inherit; font-size: var(--font-size-footnote);
  color: var(--color-foreground); cursor: pointer;
  min-height: var(--spacing-tap-min);
}
.tp-trip-country-chip:hover,
.tp-trip-country-chip[aria-pressed="true"] {
  background: var(--color-accent-subtle);
  color: var(--color-accent-deep);
  border-color: var(--color-accent);
}
`;

const COLLAPSED_COUNT = 8;

interface TripCountryFieldProps {
  selected: readonly string[];
  options: readonly string[] | null;
  suggested: readonly string[];
  hasDestinations: boolean;
  onAdd: (code: string) => void;
  onRemove: (code: string) => void;
  rowClassName: string;
}

export default function TripCountryField({ selected, options, suggested, hasDestinations, onAdd, onRemove, rowClassName }: TripCountryFieldProps) {
  const [picking, setPicking] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const empty = selected.length === 0;
  const showChips = empty || picking;
  return (
    <div className={rowClassName} data-testid="trip-country-field" role="group" aria-labelledby="trip-country-label">
      <style>{STYLES}</style>
      <label id="trip-country-label">國家</label>
      {!empty && (
        <ul className="tp-trip-country-list" aria-label="已選國家">
          {selected.map((code) => (
            <li key={code} className="tp-trip-country-row" data-testid={`trip-country-row-${code}`}>
              <span>
                {countryName(code)}
                {suggested.includes(code) && <span className="tp-trip-country-sub">依目的地帶入</span>}
              </span>
              <button
                type="button"
                className="tp-trip-country-remove"
                onClick={() => onRemove(code)}
                aria-label={`移除國家：${countryName(code)}`}
              >
                <Icon name="x-mark" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {empty && (
        <p className="tp-trip-country-note" role="status">
          {hasDestinations
            ? '抓不到目的地所在的國家。請從常去國家挑一個，用來建議旅行幣別。'
            : '加入目的地後會帶入國家，也可以直接從常去國家挑。'}
        </p>
      )}
      {!empty && (
        <button
          type="button"
          className="tp-trip-country-pick"
          aria-expanded={picking}
          onClick={() => setPicking((p) => !p)}
        >
          從常去國家挑
        </button>
      )}
      {showChips && !options && (
        <p className="tp-trip-country-note">需要連線才能載入常去國家。</p>
      )}
      {showChips && options && (
        <div className="tp-trip-country-chips" aria-label="常去國家">
          {options.filter((code, index) => showAll || index < COLLAPSED_COUNT || selected.includes(code)).map((code) => {
            const on = selected.includes(code);
            return (
              <button
                key={code}
                type="button"
                className="tp-trip-country-chip"
                aria-pressed={on}
                onClick={() => (on ? onRemove(code) : onAdd(code))}
                data-testid={`trip-country-chip-${code}`}
              >
                {countryName(code)}
              </button>
            );
          })}
          {!showAll && options.length > COLLAPSED_COUNT && (
            <button type="button" className="tp-trip-country-pick" onClick={() => setShowAll(true)}>
              更多國家
            </button>
          )}
        </div>
      )}
    </div>
  );
}
