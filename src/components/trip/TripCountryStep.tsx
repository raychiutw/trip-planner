import { useState } from 'react';
import { FormGroup, FormRow } from '../form/FormRows';
import Icon from '../shared/Icon';
import { countryName } from '../../lib/tripCountries';

const STYLES = `
.tp-trip-country-note { margin: 0 16px 16px; font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-muted); }
.tp-trip-country-chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 22px; }
`;

const COLLAPSED_COUNT = 8;

interface TripCountryStepProps {
  selected: readonly string[];
  options: readonly string[] | null;
  suggested: readonly string[];
  hasDestinations: boolean;
  onAdd: (code: string) => void;
  onRemove: (code: string) => void;
}

export default function TripCountryStep({ selected, options, suggested, hasDestinations, onAdd, onRemove }: TripCountryStepProps) {
  const [picking, setPicking] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const empty = selected.length === 0;
  const mustPick = empty && hasDestinations;
  const showChips = mustPick || picking;
  return (
    <div data-testid="trip-country-field">
      <style>{STYLES}</style>
      {empty && (
        <p className="tp-trip-country-note" role="status">
          {hasDestinations
            ? '抓不到目的地所在的國家。請從常去國家挑一個，用來建議旅行幣別。'
            : '加入目的地後會帶入國家，也可以直接從常去國家挑。'}
        </p>
      )}
      {!mustPick && (
        <FormGroup>
          {selected.map((code) => (
            <FormRow
              key={code}
              testId={`trip-country-row-${code}`}
              label={countryName(code)}
              detail={suggested.includes(code) ? '依目的地帶入' : undefined}
              accessory={(
                <button type="button" className="tp-form-line-menu" onClick={() => onRemove(code)} aria-label={`移除國家：${countryName(code)}`}>
                  <Icon name="x-mark" />
                </button>
              )}
            />
          ))}
          <FormRow action label="從常去國家挑" onPress={() => setPicking((p) => !p)} testId="trip-country-pick" />
        </FormGroup>
      )}
      {showChips && !options && <p className="tp-trip-country-note">需要連線才能載入常去國家。</p>}
      {showChips && options && (
        <div className="tp-trip-country-chips" role="group" aria-label="常去國家">
          {options.filter((code, index) => showAll || index < COLLAPSED_COUNT || selected.includes(code)).map((code) => {
            const on = selected.includes(code);
            return (
              <button
                key={code}
                type="button"
                className="tp-btn tp-btn-inline"
                aria-pressed={on}
                onClick={() => (on ? onRemove(code) : onAdd(code))}
                data-testid={`trip-country-chip-${code}`}
              >
                {countryName(code)}
              </button>
            );
          })}
          {!showAll && options.length > COLLAPSED_COUNT && (
            <button type="button" className="tp-btn tp-btn-inline" onClick={() => setShowAll(true)}>更多國家</button>
          )}
        </div>
      )}
    </div>
  );
}
