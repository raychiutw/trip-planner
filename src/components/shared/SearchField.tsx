import { useRef, useState, type ComponentProps, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import clsx from 'clsx';
import { shortcutAttrs, shortcutTitle } from '../../lib/globalShortcuts';
import Icon from './Icon';

type InputProps = Omit<ComponentProps<'input'>, 'ref' | 'type' | 'value' | 'defaultValue' | 'onChange' | 'onSubmit' | 'onFocus' | 'aria-label'>;

export interface SearchFieldProps extends InputProps {
  /** 給讀屏的名稱；沒給 placeholder 時也當提示文字。 */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** 按 Enter 才查詢的頁面才需要；邊打邊篩的清單不用給。 */
  onSubmit?: () => void;
  /** 欄位右側的篩選鈕，搜尋中讓位給 ✕。 */
  trailing?: ReactNode;
  /** 這個畫面的主要搜尋欄：⌥⌘F 會聚焦到這裡。 */
  shortcut?: boolean;
  /** 頁面要自己把焦點放回欄位時才給。 */
  inputRef?: RefObject<HTMLInputElement | null>;
}

const keepInputFocus = (e: MouseEvent) => e.preventDefault();

/** 全站唯一的搜尋欄（#1914）。清除只清文字；✕ 清空文字並離開欄位，兩者都呼叫 `onChange('')`。 */
export default function SearchField({
  label, value, onChange, onSubmit, trailing, shortcut = false, placeholder = label, className, onKeyDown, inputRef: givenRef, ...input
}: SearchFieldProps) {
  const ownRef = useRef<HTMLInputElement>(null);
  const inputRef = givenRef ?? ownRef;
  const [active, setActive] = useState(false);

  const clear = () => {
    if (value) onChange('');
    inputRef.current?.focus();
  };
  const end = () => {
    if (value) onChange('');
    inputRef.current?.blur();
    setActive(false);
  };
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (e.key === 'Escape' && value) {
      e.preventDefault();
      onChange('');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onSubmit?.();
      if (window.matchMedia?.('(pointer: coarse)').matches) e.currentTarget.blur();
    }
  };

  return (
    <div
      className={clsx('tp-search', className)}
      role="search"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setActive(false); }}
    >
      <div className="tp-search-pill">
        <Icon name="search" />
        <input
          autoComplete="off"
          enterKeyHint="search"
          title={shortcut ? shortcutTitle('搜尋', 'search') : undefined}
          {...(shortcut ? shortcutAttrs('search') : {})}
          {...input}
          ref={inputRef}
          type="search"
          className="tp-search-input"
          aria-label={label}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setActive(true)}
          onKeyDown={handleKeyDown}
        />
        {value && (
          <button type="button" className="tp-search-clear" aria-label="清除文字" onMouseDown={keepInputFocus} onClick={clear}>
            <span><Icon name="x-mark" /></span>
          </button>
        )}
      </div>
      {active ? (
        <button type="button" className="tp-btn tp-btn-circle" aria-label="結束搜尋" title="結束搜尋" onMouseDown={keepInputFocus} onClick={end}>
          <Icon name="x-mark" />
        </button>
      ) : trailing}
    </div>
  );
}
