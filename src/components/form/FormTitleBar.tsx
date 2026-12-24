import type { ReactNode } from 'react';
import Icon from '../shared/Icon';

export interface FormTitleBarButton {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  testId?: string;
}

export interface FormTitleBarProps {
  title: string;
  titleId?: string;
  headingLevel?: 'h1' | 'h2';
  /** cancel＝✕；back＝‹；text＝直接寫出 label 的膠囊（例如「全選」） */
  leading?: FormTitleBarButton & { kind: 'cancel' | 'back' | 'text' };
  /** ✓。沒給 onPress 時是所在 form 的送出按鈕。text＝直接寫出 label 的膠囊（例如「移動」）。 */
  confirm?: FormTitleBarButton & { busy?: boolean; text?: boolean };
  /** 沒有 ✓ 的頁面，右上角放一個動作（例如 ＋）。 */
  action?: FormTitleBarButton & { icon: string };
  /** 寬版整頁標題靠左；視窗與手機子頁置中（預設）。 */
  align?: 'center' | 'start';
  /** 掛在標題列下的小選單（捨棄確認）。 */
  children?: ReactNode;
}

export default function FormTitleBar({ title, titleId, headingLevel: Heading = 'h2', leading, confirm, action, align = 'center', children }: FormTitleBarProps) {
  return (
    <div className={`tp-form-bar${align === 'start' ? ' is-start' : ''}`} data-testid="form-title-bar">
      <span className="tp-form-bar-shade tp-glass" aria-hidden="true" />
      <span className="tp-form-bar-side">
        {leading && (
          <button
            type="button"
            className={`tp-form-bar-btn tp-btn${leading.kind === 'text' ? '' : ' tp-btn-circle'}`}
            aria-label={leading.label}
            title={leading.label}
            disabled={leading.disabled}
            onClick={leading.onPress}
            data-testid={leading.testId}
          >
            {leading.kind === 'text' ? leading.label : <Icon name={leading.kind === 'back' ? 'chevron-left' : 'x-mark'} />}
          </button>
        )}
      </span>
      <Heading id={titleId} className="tp-form-bar-title">{title}</Heading>
      <span className="tp-form-bar-side is-end">
        {action && (
          <button
            type="button"
            className="tp-form-bar-btn tp-btn tp-btn-circle"
            aria-label={action.label}
            title={action.label}
            disabled={action.disabled}
            onClick={action.onPress}
            data-testid={action.testId}
          >
            <Icon name={action.icon} />
          </button>
        )}
        {confirm && (
          <button
            type={confirm.onPress ? 'button' : 'submit'}
            className={`tp-form-bar-btn tp-btn ${confirm.text ? '' : 'tp-btn-circle '}tp-btn-primary`}
            aria-label={confirm.label}
            title={confirm.label}
            aria-busy={confirm.busy || undefined}
            disabled={confirm.disabled || confirm.busy}
            onClick={confirm.onPress}
            data-testid={confirm.testId}
          >
            {confirm.busy ? <span className="tp-form-bar-spinner" aria-hidden="true" /> : confirm.text ? confirm.label : <Icon name="check" />}
          </button>
        )}
      </span>
      {children}
    </div>
  );
}
