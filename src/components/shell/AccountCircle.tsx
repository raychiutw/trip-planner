/**
 * AccountCircle — 標題列右上的帳號圓鈕（人像圖示，比照 App；#1701）→ /account；匿名 → /login。
 * 每個寬度都在同一個位置；側欄不另外放帳號（#1926，照 #1911 原型）。
 */
import { Link, useLocation } from 'react-router-dom';
import Icon from '../shared/Icon';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useAccountSheet } from '../../contexts/AccountSheetContext';

export const ACCOUNT_CIRCLE_STYLES = `
.tp-account-circle {
  width: 44px; height: 44px; border-radius: var(--radius-full);
  display: grid; place-items: center; flex-shrink: 0;
  text-decoration: none; cursor: pointer;
  color: var(--color-foreground);
}
.tp-account-circle-avatar {
  width: 22px; height: 22px; border-radius: var(--radius-full);
  display: grid; place-items: center;
  border: 1.5px solid currentColor; /* 線條 person.crop.circle（依 App） */
}
.tp-account-circle .svg-icon { width: 14px; height: 14px; }
.tp-account-circle:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
@media (min-width: 761px) {
  .tp-account-circle {
    background: var(--tabbar-tint);
    backdrop-filter: var(--tabbar-filter);
    border: var(--tabbar-rim);
    box-shadow: var(--tabbar-shadow);
  }
}
`;

export default function AccountCircle() {
  const { user } = useCurrentUser();
  const location = useLocation();
  const { openSheet } = useAccountSheet();

  // 載入中（undefined）先不佔位，避免閃爍；解析後才顯示。
  if (user === undefined) return null;

  if (!user) {
    return (
      <>
        <style>{ACCOUNT_CIRCLE_STYLES}</style>
        <Link
          to="/login"
          className="tp-account-circle"
          aria-label="登入"
          data-testid="titlebar-account"
        >
          <span className="tp-account-circle-avatar"><Icon name="nav-account" /></span>
        </Link>
      </>
    );
  }

  return (
    <>
      <style>{ACCOUNT_CIRCLE_STYLES}</style>
      <Link
        to="/account"
        id="account-sheet-open"
        className="tp-account-circle"
        aria-label="帳號"
        data-testid="titlebar-account"
        onClick={() => openSheet(location)}
      >
        <span className="tp-account-circle-avatar"><Icon name="nav-account" /></span>
      </Link>
    </>
  );
}
