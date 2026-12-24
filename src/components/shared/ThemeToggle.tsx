/**
 * ThemeToggle — 3-way 深淺模式 segmented control（淺色 / 跟隨系統 / 深色）.
 *
 * Used by AppearanceSettingsPage and SessionsPage.
 * Backed by useDarkMode — writes to localStorage('color-mode'), toggles
 * `body.dark`, and updates <meta name="theme-color">.
 */
import { useDarkMode } from '../../hooks/useDarkMode';

const SCOPED_STYLES = `
.tp-theme-toggle { align-self: stretch; }
`;

const OPTIONS: Array<{ key: 'light' | 'auto' | 'dark'; label: string }> = [
  { key: 'light', label: '淺色' },
  { key: 'auto', label: '跟隨系統' },
  { key: 'dark', label: '深色' },
];

export interface ThemeToggleProps {
  /** Optional testId prefix; defaults to "theme". */
  testId?: string;
}

export default function ThemeToggle({ testId = 'theme' }: ThemeToggleProps = {}) {
  const { colorMode, setColorMode } = useDarkMode();
  return (
    <>
      <style>{SCOPED_STYLES}</style>
      <div className="tp-theme-toggle tp-segment" role="group" aria-label="深淺模式" data-testid={`${testId}-toggle`}>
        {OPTIONS.map((o) => (
          <button
            key={o.key}
            type="button"
            className="tp-theme-toggle-btn"
            aria-pressed={colorMode === o.key}
            onClick={() => setColorMode(o.key)}
            data-testid={`${testId}-${o.key}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </>
  );
}
