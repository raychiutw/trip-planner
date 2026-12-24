/**
 * NotificationsSettingsPage — Section 2 (terracotta-account-hub-page) sub-page
 *
 * Route: /account/notifications
 * Stub page — mockup section 19 規範有此 row，通知功能尚未開放。
 * 規劃中的類型僅供說明，並非可操作設定。
 */
import { useNavigate } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import { FormGroup, FormRow } from '../components/form/FormRows';
import Icon from '../components/shared/Icon';

const SCOPED_STYLES = `
.tp-notif-shell { min-height: 100%; background: var(--color-background); overflow-y: auto; }
.tp-notif-inner { max-width: 560px; margin: 0 auto; padding: 16px 16px 64px; }
`;

const PLANNED_TYPES = [
  { key: 'trip-update', icon: 'home', title: '行程更新通知', helper: '旅伴改了行程' },
  { key: 'invitation', icon: 'group', title: '旅伴邀請', helper: '收到新的共編邀請' },
  { key: 'system', icon: 'info', title: '系統通知', helper: 'Tripline 維護、版本更新' },
];

export default function NotificationsSettingsPage() {
  useRequireAuth();
  const navigate = useNavigate();

  const sidebar = <DesktopSidebarConnected />;
  const main = (
    <div className="tp-notif-shell" data-testid="notifications-page">
      <TitleBar title="通知設定" back={() => navigate('/account')} backLabel="帳號" />
      <div className="tp-notif-inner">
        <FormGroup title="規劃中的通知類型" note="通知功能尚未開放，目前無法設定或接收通知。">
          {PLANNED_TYPES.map((t) => (
            <FormRow key={t.key} leading={<span className="tp-form-line-icon" aria-hidden="true"><Icon name={t.icon} /></span>} label={t.title} detail={t.helper} value="規劃中" testId={`notif-row-${t.key}`} />
          ))}
        </FormGroup>
      </div>
    </div>
  );

  return (
    <>
      <style>{SCOPED_STYLES}</style>
      <AppShell sidebar={sidebar} main={main} bottomNav={<GlobalBottomNav authed={true} />} />
    </>
  );
}
