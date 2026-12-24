import { useState } from 'react';
import Icon from '../shared/Icon';
import { countryName } from '../../lib/tripCountries';

const STYLES = `
.tp-trip-country { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-height: 52px; padding: 8px 16px; box-sizing: border-box; }
.tp-trip-country-label { flex: 1 1 auto; font-size: var(--font-size-body); }
.tp-trip-country-list { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin: 0; padding: 0; list-style: none; }
.tp-trip-country-row {
  display: inline-flex; align-items: center;
  min-height: 36px; padding-left: 14px;
  border-radius: var(--radius-full);
  background: var(--color-accent-bg); color: var(--color-selected-fg);
  font-size: var(--font-size-subheadline); font-weight: 600;
}
.tp-trip-country-remove {
  display: grid; place-items: center;
  width: 44px; height: 44px; margin: -4px 0;
  border: 0; border-radius: var(--radius-full);
  background: transparent; color: inherit; cursor: pointer;
}
.tp-trip-country-remove .svg-icon { width: 16px; height: 16px; }
.tp-trip-country-remove:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-trip-country-note { flex-basis: 100%; margin: 0; font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-muted); }
.tp-trip-country-chips { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 0; }
`;

const COLLAPSED_COUNT = 8;

interface TripCountryFieldProps {
  selected: readonly string[];
  options: readonly string[] | null;
  suggested: readonly string[];
  hasDestinations: boolean;
  onAdd: (code: string) => void;
  onRemove: (code: string) => void;
}

export default function TripCountryField({ selected, options, suggested, hasDestinations, onAdd, onRemove }: TripCountryFieldProps) {
  const [picking, setPicking] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const empty = selected.length === 0;
  const showChips = empty || picking;
  return (
    <div className="tp-trip-country" data-testid="trip-country-field" role="group" aria-labelledby="trip-country-label">
      <style>{STYLES}</style>
      <span id="trip-country-label" className="tp-trip-country-label">國家</span>
      {!empty && (
        <ul className="tp-trip-country-list" aria-label="已選國家">
          {selected.map((code) => (
            <li key={code} className="tp-trip-country-row" data-testid={`trip-country-row-${code}`}>
              <span title={suggested.includes(code) ? '依目的地帶入' : undefined}>{countryName(code)}</span>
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
          className="tp-trip-country-pick tp-btn tp-btn-inline"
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
                className="tp-trip-country-chip tp-btn tp-btn-inline"
                aria-pressed={on}
                onClick={() => (on ? onRemove(code) : onAdd(code))}
                data-testid={`trip-country-chip-${code}`}
              >
                {countryName(code)}
              </button>
            );
          })}
          {!showAll && options.length > COLLAPSED_COUNT && (
            <button type="button" className="tp-trip-country-pick tp-btn tp-btn-inline" onClick={() => setShowAll(true)}>
              更多國家
            </button>
          )}
        </div>
      )}
    </div>
  );
}
