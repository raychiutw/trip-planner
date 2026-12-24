import Icon from './Icon';

interface FilterConditionProps {
  /** 套用中的條件，例如「搜尋「東京」」。 */
  label: string;
  onClear: () => void;
  testId?: string;
}

/** 清單上方寫出套用中的條件（#1914）；按了就清除這一項。 */
export default function FilterCondition({ label, onClear, testId }: FilterConditionProps) {
  return (
    <button type="button" className="tp-btn tp-btn-inline tp-filter-condition" onClick={onClear} data-testid={testId}>
      <span>{label}</span>
      <Icon name="x-mark" />
      <span className="sr-only">，清除</span>
    </button>
  );
}
