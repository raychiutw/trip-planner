/**
 * CheckRow — inset grouped 群組裡的一列勾選（checkbox）或單選（radio）。
 *
 * 原生 input 透明鋪滿整列（觸控目標＝整列 ≥44px，HIG A1），看得到的方框／圓點是旁邊的 .tp-check-box；
 * 焦點指示畫在整列上（WCAG 2.4.7）。群組容器不裁切（outline 要畫在列外），圓角由首尾列自己負責。
 * 改密碼頁、存取權杖建立表單、MCP 同意頁共用這一份；版面差異（巢狀清單的內距等）由各頁容器覆寫。
 */
import type { ReactNode } from 'react';
import Icon from './Icon';

export const CHECK_ROW_STYLES = `
.tp-check { position: relative; display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; min-height: 52px; box-sizing: border-box; }
.tp-check + .tp-check { border-top: 1px solid var(--color-border); }
.tp-check:first-child { border-top-left-radius: var(--radius-lg); border-top-right-radius: var(--radius-lg); }
.tp-check:last-child { border-bottom-left-radius: var(--radius-lg); border-bottom-right-radius: var(--radius-lg); }
.tp-check:focus-within { z-index: 1; background: var(--color-accent-subtle); outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
.tp-check input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.tp-check input:disabled { cursor: not-allowed; }
.tp-check-box { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; margin-top: 1px; border: 2px solid var(--color-muted); border-radius: 6px; color: var(--color-accent-foreground); box-sizing: border-box; }
.tp-check-box svg { width: 14px; height: 14px; visibility: hidden; }
.tp-check input:checked + .tp-check-box { background: var(--color-accent-fill); border-color: var(--color-accent-fill); }
.tp-check input:checked + .tp-check-box svg { visibility: visible; }
.tp-check input:disabled + .tp-check-box { opacity: .6; }
.tp-check-box.is-radio { border-radius: 50%; }
.tp-check-box.is-radio::after { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--color-accent-foreground); visibility: hidden; }
.tp-check input:checked + .tp-check-box.is-radio::after { visibility: visible; }
.tp-check-main { min-width: 0; }
.tp-check-name { font-weight: 600; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.tp-check-desc { display: block; font-size: var(--font-size-footnote); color: var(--color-muted); margin-top: 2px; }
`;

export interface CheckRowProps {
  type?: 'checkbox' | 'radio';
  name?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  title: ReactNode;
  desc?: ReactNode;
  /** 標題旁的標示（例如「會改動資料」「必要」）。 */
  extra?: ReactNode;
  /** 放在 label（整列）上的 data-testid。 */
  testId?: string;
  /** 放在 input 上的 data-testid。 */
  inputTestId?: string;
  describedBy?: string;
}

/** 樣式由使用端以 `<style>{CHECK_ROW_STYLES}</style>` 注入一次（同頁多列不重複注入）。 */
export default function CheckRow({ type = 'checkbox', name, checked, disabled, onChange, title, desc, extra, testId, inputTestId, describedBy }: CheckRowProps) {
  return (
    <label className="tp-check" data-testid={testId}>
      <input type={type} name={name} checked={checked} disabled={disabled} onChange={onChange} data-testid={inputTestId} aria-describedby={describedBy} />
      <span className={`tp-check-box${type === 'radio' ? ' is-radio' : ''}`} aria-hidden="true">{type === 'checkbox' && <Icon name="check" />}</span>
      <span className="tp-check-main">
        <span className="tp-check-name">{title}{extra}</span>
        {desc && <span className="tp-check-desc">{desc}</span>}
      </span>
    </label>
  );
}
