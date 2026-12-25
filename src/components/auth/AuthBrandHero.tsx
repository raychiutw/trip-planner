/**
 * AuthBrandHero — desktop right-pane brand hero for auth pages
 *
 * Shows on ≥1024px only (display:none below). Mirrors mockup-{login|signup|
 * forgot}-v2.html aside-* pattern. Used by SignupPage / ForgotPasswordPage /
 * ResetPasswordPage / EmailVerifyPendingPage. (LoginPage uses an inline copy
 * of this pattern — folded into shared component in a future cleanup PR.)
 *
 * Layout responsibility split:
 *   - This component: brand hero <aside> + its scoped styles
 *   - Caller page: shell-level grid (1fr/1fr ≥1024px) and form-side wrapper.
 *     See `AUTH_LAYOUT_STYLES` for the snippet pages embed in their SCOPED_STYLES.
 */
import type { ReactNode } from 'react';

/**
 * Styles a page must include in its SCOPED_STYLES so the brand hero sits
 * correctly next to the form card. Pages already define `.tp-{ns}-shell` and
 * a `tp-{ns}-form-side` wrapper — `ns` is `auth` or `verify` depending on the
 * page's existing class prefix.
 */
export const AUTH_LAYOUT_STYLES = `
.tp-auth-form-side, .tp-verify-form-side {
  width: 100%;
  display: flex; align-items: center; justify-content: center;
}
@media (min-width: 1024px) {
  .tp-auth-shell, .tp-verify-shell {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: stretch;
    padding: 0;
  }
  .tp-auth-form-side, .tp-verify-form-side {
    padding: 48px;
  }
}
`;

const HERO_STYLES = `
.tp-auth-brand-hero {
  display: none;
  background: var(--color-hero);
  color: var(--color-foreground);
  padding: 56px 48px;
  position: relative;
  overflow: hidden;
  flex-direction: column;
  justify-content: space-between;
}
@media (min-width: 1024px) {
  .tp-auth-brand-hero { display: flex; }
}
.tp-auth-brand-hero::before {
  content: '';
  position: absolute;
  top: -36px; right: -36px;
  width: 200px; height: 200px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-accent) 30%, var(--color-hero));
  box-shadow:
    0 0 0 60px var(--color-hero),
    0 0 0 62px color-mix(in srgb, var(--color-accent) 45%, var(--color-hero)),
    0 0 0 120px var(--color-hero),
    0 0 0 122px color-mix(in srgb, var(--color-accent) 35%, var(--color-hero));
  pointer-events: none;
}
.tp-bs-eyebrow {
  font-size: var(--font-size-eyebrow);
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  opacity: 0.7;
  position: relative; z-index: 2;
}
.tp-bs-display {
  font-size: var(--font-size-large-title); font-weight: 900;
  letter-spacing: -0.03em; line-height: 1.1;
  margin: 16px 0 24px;
  position: relative; z-index: 2;
  max-width: 400px;
}
.tp-bs-sub {
  font-size: var(--font-size-subheadline); line-height: 1.6;
  opacity: 0.85;
  max-width: 380px;
  margin-bottom: 24px;
  position: relative; z-index: 2;
}
.tp-bs-features {
  display: flex; flex-direction: column;
  gap: 18px;
  position: relative; z-index: 2;
}
.tp-bs-feature {
  display: flex; gap: 14px;
  align-items: flex-start;
}
.tp-bs-feature .tp-feat-icon {
  width: 36px; height: 36px;
  border-radius: var(--radius-md);
  background: var(--color-secondary);
  display: grid; place-items: center;
  flex-shrink: 0;
  color: var(--color-accent-text);
}
.tp-bs-feature .tp-feat-icon svg {
  width: 18px; height: 18px;
  stroke: currentColor; fill: none;
  stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
}
.tp-bs-feature .tp-feat-body { padding-top: 4px; }
.tp-bs-feature .tp-feat-title {
  font-size: var(--font-size-subheadline); font-weight: 700;
  letter-spacing: -0.005em;
}
.tp-bs-feature .tp-feat-desc {
  font-size: var(--font-size-caption); opacity: 0.78;
  margin-top: 2px; line-height: 1.5;
}
.tp-bs-footnote {
  font-size: var(--font-size-caption2);
  opacity: 0.8; /* #1423：0.6 落在 hero 底上只有 3.7–3.9；0.8 ≥ 4.9，仍是頁面最淡的一行 */
  letter-spacing: 0.12em;
  text-transform: uppercase;
  font-weight: 600;
  position: relative; z-index: 2;
}
`;

export interface HeroItem {
  /** Inner SVG content (paths/circles) — the wrapper svg + viewBox is provided */
  icon: ReactNode;
  title: string;
  desc: string;
}

export interface AuthBrandHeroProps {
  eyebrow: string;
  headline: ReactNode;
  sub?: string;
  items: HeroItem[];
  footnote?: string;
}

export default function AuthBrandHero({ eyebrow, headline, sub, items, footnote }: AuthBrandHeroProps) {
  return (
    <>
      <style>{HERO_STYLES}</style>
      <aside className="tp-auth-brand-hero" data-testid="auth-brand-hero" aria-hidden="true">
        <div className="tp-bs-eyebrow">{eyebrow}</div>
        <div>
          <h2 className="tp-bs-display">{headline}</h2>
          {sub && <p className="tp-bs-sub">{sub}</p>}
          <div className="tp-bs-features">
            {items.map((item, i) => (
              <div className="tp-bs-feature" key={i}>
                <div className="tp-feat-icon">
                  <svg viewBox="0 0 24 24">{item.icon}</svg>
                </div>
                <div className="tp-feat-body">
                  <div className="tp-feat-title">{item.title}</div>
                  <div className="tp-feat-desc">{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        {footnote && <div className="tp-bs-footnote">{footnote}</div>}
      </aside>
    </>
  );
}
