import Icon from '../shared/Icon';

export interface FormBarConfirmProps {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  busy?: boolean;
  testId?: string;
  text?: boolean;
}

export default function FormBarConfirm({ label, onPress, disabled, busy, testId, text }: FormBarConfirmProps) {
  return (
    <button
      type={onPress ? 'button' : 'submit'}
      className={`tp-form-bar-btn tp-btn ${text ? '' : 'tp-btn-circle '}tp-btn-primary`}
      onClick={onPress}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      aria-label={label}
      title={label}
      data-testid={testId}
    >
      {busy ? <span className="tp-form-bar-spinner" aria-hidden="true" /> : text ? label : <Icon name="check" />}
    </button>
  );
}
