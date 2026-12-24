import { createContext, useContext, useId, useMemo, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../shared/Icon';
import TripCalendar from '../TripCalendar';
import TripTimeColumns from '../TripTimeColumns';
import { formatDateWithWeekday } from '../../lib/formDate';

const ExpandedRowContext = createContext<{ openId: string | null; setOpenId: (id: string | null) => void } | null>(null);

/** 同一組可以有很多列，同時只展開一列。 */
function useExpanded(id: string) {
  const [ownOpenId, setOwnOpenId] = useState<string | null>(null);
  const group = useContext(ExpandedRowContext);
  const { openId, setOpenId } = group ?? { openId: ownOpenId, setOpenId: setOwnOpenId };
  return { open: openId === id, setOpen: (open: boolean) => setOpenId(open ? id : null) };
}

export function FormGroup({ title, note, noteTone, children, testId }: { title?: string; note?: ReactNode; noteTone?: 'error'; children: ReactNode; testId?: string }) {
  const id = useId();
  const [openId, setOpenId] = useState<string | null>(null);
  const expanded = useMemo(() => ({ openId, setOpenId }), [openId]);
  return (
    <section
      className="tp-form-group"
      role={title ? 'group' : undefined}
      aria-labelledby={title ? `${id}-title` : undefined}
      aria-describedby={note ? `${id}-note` : undefined}
      data-testid={testId}
    >
      {title && <h3 id={`${id}-title`} className="tp-form-group-title">{title}</h3>}
      <div className="tp-form-group-card">
        <ExpandedRowContext.Provider value={expanded}>{children}</ExpandedRowContext.Provider>
      </div>
      {note && <p id={`${id}-note`} className={`tp-form-group-note${noteTone ? ' is-error' : ''}`} role={noteTone ? 'alert' : undefined}>{note}</p>}
    </section>
  );
}

export interface FormRowProps {
  label: ReactNode;
  /** 名稱下方的小字。 */
  detail?: ReactNode;
  /** 右側的值。 */
  value?: ReactNode;
  /** 右側的按鈕等可操作內容；有 onPress 的列不能放。 */
  accessory?: ReactNode;
  /** 左側的圖示或編號。 */
  leading?: ReactNode;
  /** 給了就是整列可按，右側有 ›。 */
  onPress?: () => void;
  /** 和 onPress 相同，但整列是連結。 */
  to?: string;
  /** 整列是動作（例如「加到最後」）：柔褐字、沒有 ›。 */
  action?: boolean;
  /** 和 action 一起用：刪除等無法復原的動作，紅字。 */
  danger?: boolean;
  disabled?: boolean;
  testId?: string;
}

export function FormRow({ label, detail, value, accessory, leading, onPress, to, action = false, danger = false, disabled, testId }: FormRowProps) {
  const content = (
    <>
      {leading}
      <span className="tp-form-line-label">{label}{detail && <small>{detail}</small>}</span>
      {value != null && <>{' '}<span className="tp-form-line-value">{value}</span></>}
      {accessory}
      {(to || onPress) && !action && <span className="tp-form-line-chevron" aria-hidden="true"><Icon name="chevron-right" /></span>}
    </>
  );
  if (to) return <Link to={to} className="tp-form-line" data-testid={testId}>{content}</Link>;
  if (!onPress) return <div className="tp-form-line" data-testid={testId}>{content}</div>;
  return (
    <button type="button" className={`tp-form-line${action ? ' is-action' : ''}${danger ? ' is-danger' : ''}`} onClick={onPress} disabled={disabled} data-testid={testId}>
      {content}
    </button>
  );
}

type FieldProps<T> = Omit<T, 'onChange' | 'value' | 'className'> & { label: string; value: string; onChange: (value: string) => void; testId?: string; error?: string };

function FormField({ error, children }: { error?: string; children: (aria: { 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode }) {
  const errorId = useId();
  return (
    <div className="tp-form-field">
      {children(error ? { 'aria-invalid': true, 'aria-describedby': errorId } : {})}
      {error && <p id={errorId} className="tp-form-field-error" role="alert">{error}</p>}
    </div>
  );
}

/** 整列就是輸入框；名稱給螢幕閱讀器，畫面上看 placeholder。 */
export function FormTextRow({ label, value, onChange, testId, error, ...rest }: FieldProps<InputHTMLAttributes<HTMLInputElement>>) {
  return <FormField error={error}>{(aria) => <input type="text" {...rest} {...aria} className="tp-form-input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />}</FormField>;
}

/** 左邊看得到名稱、右邊直接輸入的列。 */
export function FormInputRow({ label, ariaLabel = label, value, onChange, testId, ...rest }: Omit<FieldProps<InputHTMLAttributes<HTMLInputElement>>, 'error'> & { ariaLabel?: string }) {
  return (
    <label className="tp-form-line tp-form-input-line">
      <span className="tp-form-input-label">{label}</span>
      <input type="text" autoComplete="off" {...rest} aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
    </label>
  );
}

export function FormTextAreaRow({ label, value, onChange, testId, error, rows = 3, ...rest }: FieldProps<TextareaHTMLAttributes<HTMLTextAreaElement>>) {
  return <FormField error={error}>{(aria) => <textarea {...rest} {...aria} rows={rows} className="tp-form-input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />}</FormField>;
}

interface PickerRowProps {
  label: string;
  /** 螢幕閱讀器用的完整名稱，預設等於 label。 */
  ariaLabel?: string;
  text: string;
  isPlaceholder: boolean;
  disabled?: boolean;
  testId?: string;
  children: (collapse: () => void) => ReactNode;
}

function PickerRow({ label, ariaLabel = label, text, isPlaceholder, disabled, testId, children }: PickerRowProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { open, setOpen } = useExpanded(id);
  const collapse = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    collapse();
  };
  return (
    <div className="tp-form-picker" onKeyDown={onKeyDown} data-testid={testId}>
      <div className="tp-form-line">
        <span className="tp-form-line-label">{label}</span>
        <button
          ref={triggerRef}
          type="button"
          className={`tp-form-picker-trigger tp-btn tp-btn-value${isPlaceholder ? ' is-placeholder' : ''}`}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-label={`${text}，${ariaLabel}`}
          disabled={disabled}
          onClick={() => setOpen(!open)}
        >
          {text}
        </button>
      </div>
      {open && <div id={id} className="tp-form-picker-panel">{children(collapse)}</div>}
    </div>
  );
}

interface DateTimeRowProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  testId?: string;
}

/** 值是 `YYYY-MM-DD`；month 是還沒選日期時先翻到哪一天的月份。 */
export function FormDateRow({ value, onChange, min, max, month, clearable = false, placeholder = '選擇', ...row }: DateTimeRowProps & { min?: string; max?: string; month?: string; clearable?: boolean }) {
  return (
    <PickerRow {...row} text={value ? formatDateWithWeekday(value) : placeholder} isPlaceholder={!value}>
      {(collapse) => (
        <>
          <TripCalendar value={value} min={min} max={max} month={month} onSelect={(day) => { onChange(day); collapse(); }} />
          {clearable && value && (
            <button type="button" className="tp-form-picker-clear tp-btn tp-btn-inline" onClick={() => { onChange(''); collapse(); }}>清除日期</button>
          )}
        </>
      )}
    </PickerRow>
  );
}

/** 值是 `HH:MM`，沒填是空字串。 */
export function FormTimeRow({ value, onChange, minuteStep, clearable = false, placeholder = '選擇', ...row }: DateTimeRowProps & { minuteStep?: number; clearable?: boolean }) {
  return (
    <PickerRow {...row} text={value || placeholder} isPlaceholder={!value}>
      {(collapse) => (
        <>
          <TripTimeColumns value={value} minuteStep={minuteStep} onPick={onChange} />
          {clearable && value && (
            <button type="button" className="tp-form-picker-clear tp-btn tp-btn-inline" onClick={() => { onChange(''); collapse(); }}>清除時間</button>
          )}
        </>
      )}
    </PickerRow>
  );
}

export function FormStepperRow({ label, value, unit, min = 0, max = Infinity, onChange, testId }: { label: string; value: number; unit: string; min?: number; max?: number; onChange: (value: number) => void; testId?: string }) {
  return (
    <div className="tp-form-line" role="group" aria-label={label} data-testid={testId}>
      <span className="tp-form-line-label">{label}</span>
      <button type="button" className="tp-form-step tp-btn tp-btn-inline" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`${label} 減 1 ${unit}`} data-testid={testId && `${testId}-minus`}>
        <Icon name="minus" />
      </button>
      <span className="tp-form-step-value" aria-live="polite" data-testid={testId && `${testId}-value`}>{value} {unit}</span>
      <button type="button" className="tp-form-step tp-btn tp-btn-inline" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`${label} 加 1 ${unit}`} data-testid={testId && `${testId}-plus`}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  detail?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  testId?: string;
}

export function FormSwitchRow({ label, detail, checked, onChange, disabled, testId }: ToggleRowProps) {
  return (
    <label className="tp-form-line">
      <span className="tp-form-line-label">{label}{detail && <small>{detail}</small>}</span>
      <input type="checkbox" role="switch" className="tp-form-switch" aria-label={label} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
    </label>
  );
}

export function FormCheckRow({ label, detail, checked, onChange, disabled, testId, accessory }: ToggleRowProps & { accessory?: ReactNode }) {
  return (
    <label className="tp-form-line">
      <input type="checkbox" className="tp-form-check" aria-label={label} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <span className="tp-form-check-mark" aria-hidden="true"><Icon name="check" /></span>
      <span className="tp-form-line-label">{label}{detail && <small>{detail}</small>}</span>
      {accessory}
    </label>
  );
}

/** 單選清單的一列；同一組給同樣的 name，選中時右側有 ✓。 */
export function FormChoiceRow({ name, label, detail, leading, value, checked, onSelect, disabled, testId }: { name: string; label: ReactNode; detail?: ReactNode; leading?: ReactNode; value?: ReactNode; checked: boolean; onSelect: () => void; disabled?: boolean; testId?: string }) {
  return (
    <label className={`tp-form-line${disabled ? ' is-disabled' : ''}`}>
      <input type="radio" name={name} className="tp-form-check" checked={checked} disabled={disabled} onChange={onSelect} data-testid={testId} />
      {leading}
      <span className="tp-form-line-label">{label}{detail && <small>{detail}</small>}</span>
      {value != null && <>{' '}<span className="tp-form-line-value">{value}</span></>}
      <span className="tp-form-choice-mark" aria-hidden="true"><Icon name="check" /></span>
    </label>
  );
}
