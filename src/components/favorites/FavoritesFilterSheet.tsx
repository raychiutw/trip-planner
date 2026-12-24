import { useId, useState } from 'react';
import FormSheet from '../form/FormSheet';
import { FormChoiceRow, FormGroup, FormRow } from '../form/FormRows';
import { FAVORITE_TYPES, type FavoriteFilters } from '../../lib/favoriteList';

export interface FavoritesFilterSheetProps {
  value: FavoriteFilters;
  /** 依數量排好的地區；只有一區時不用選。 */
  regions: string[];
  /** 各地區的數量，全部的總數在 'all'。 */
  regionCounts: ReadonlyMap<string, number>;
  onApply: (next: FavoriteFilters) => void;
  onClose: () => void;
}

/** 手機的收藏篩選視窗：按 ✓ 才套用。 */
export default function FavoritesFilterSheet({ value, regions, regionCounts, onApply, onClose }: FavoritesFilterSheetProps) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const count = (region: string) => regionCounts.get(region) ?? 0;
  return (
    <FormSheet
      title="篩選收藏"
      testId="favorites-filter-sheet"
      onClose={onClose}
      dirty={draft.type !== value.type || draft.region !== value.region}
      submit={{ label: '套用', onSubmit: () => onApply(draft), testId: 'favorites-filter-apply' }}
    >
      <section className="tp-form-group" role="group" aria-labelledby={`${id}-type`}>
        <h3 id={`${id}-type`} className="tp-form-group-title">類型</h3>
        <div className="favorites-chips">
          {FAVORITE_TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              className="tp-btn tp-btn-inline"
              aria-pressed={draft.type === t.key}
              onClick={() => setDraft((d) => ({ ...d, type: t.key }))}
              data-testid={`favorites-type-${t.key}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>
      {regions.length >= 2 && (
        <FormGroup title="地區">
          {['all', ...regions].map((r) => (
            <FormChoiceRow
              key={r}
              name="favorites-region"
              label={r === 'all' ? '全部' : r}
              value={count(r)}
              checked={draft.region === r}
              onSelect={() => setDraft((d) => ({ ...d, region: r }))}
              testId={`favorites-region-${r}`}
            />
          ))}
        </FormGroup>
      )}
      <FormGroup>
        <FormRow
          label="重設"
          action
          disabled={draft.type === 'all' && draft.region === 'all'}
          onPress={() => setDraft({ type: 'all', region: 'all' })}
          testId="favorites-filter-reset"
        />
      </FormGroup>
    </FormSheet>
  );
}
