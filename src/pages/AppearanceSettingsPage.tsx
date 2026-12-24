/**
 * AppearanceSettingsPage — Section 2 (terracotta-account-hub-page) sub-page
 *
 * Route: /account/appearance
 */
import { useNavigate } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import { FormChoiceRow, FormGroup } from '../components/form/FormRows';
import { COLOR_MODE_LABEL, useDarkMode, type ColorMode } from '../hooks/useDarkMode';

const SCOPED_STYLES = `
.tp-appearance-shell { min-height: 100%; background: var(--color-background); overflow-y: auto; }
.tp-appearance-inner { max-width: 560px; margin: 0 auto; padding: 16px 16px 64px; }
`;

const OPTIONS: readonly ColorMode[] = ['auto', 'light', 'dark'];

export default function AppearanceSettingsPage() {
  useRequireAuth();
  const navigate = useNavigate();
  const { colorMode, setColorMode } = useDarkMode();

  const sidebar = <DesktopSidebarConnected />;
  const main = (
    <div className="tp-appearance-shell" data-testid="appearance-page">
      <TitleBar title="外觀" back={() => navigate('/account')} backLabel="帳號" />
      <div className="tp-appearance-inner">
        <FormGroup title="深淺模式" note="跟隨系統會依裝置設定切換；淺色與深色會固定顯示。" testId="appearance-theme-toggle">
          {OPTIONS.map((key) => (
            <FormChoiceRow key={key} name="color-mode" label={COLOR_MODE_LABEL[key]} checked={colorMode === key} onSelect={() => setColorMode(key)} testId={`appearance-theme-${key}`} />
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
