import Icon from '../shared/Icon';

const STYLES = `
.tp-auth-bar { position: fixed; top: 0; left: 0; right: 0; z-index: 10; padding: calc(8px + env(safe-area-inset-top, 0px)) 16px 8px; }
.tp-auth-bar .tp-form-bar-btn { text-decoration: none; }
@media (min-width: 1024px) {
  .tp-auth-bar.is-split { right: 50%; }
}
@media print { .tp-auth-bar { position: static; } }
`;

/** 登入、註冊與授權頁的標題列（#1922）。離開用真的連結，可以開新分頁。 */
export default function AuthTitleBar({ title, leading, split = false }: {
  title: string;
  leading?: { kind: 'close' | 'back'; href: string; label: string; testId?: string };
  /** 桌機右半是品牌畫面：標題列只佔左半。 */
  split?: boolean;
}) {
  return (
    <header className={`tp-form-bar tp-auth-bar${split ? ' is-split' : ''}`} data-testid="auth-title-bar">
      <style>{STYLES}</style>
      <span className="tp-form-bar-shade tp-glass" aria-hidden="true" />
      <span className="tp-form-bar-side">
        {leading && (
          <a className="tp-form-bar-btn tp-btn tp-btn-circle" href={leading.href} aria-label={leading.label} title={leading.label} data-testid={leading.testId}>
            <Icon name={leading.kind === 'back' ? 'chevron-left' : 'x-mark'} />
          </a>
        )}
      </span>
      <h1 className="tp-form-bar-title">{title}</h1>
      <span className="tp-form-bar-side is-end" />
    </header>
  );
}
