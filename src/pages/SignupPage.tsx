/**
 * SignupPage — V2-P2 local password account creation
 *
 * Form fields: email + password + displayName (optional)
 * → POST /api/oauth/signup
 * → on success: POST /api/oauth/send-verification (best-effort)
 * → navigate /signup/check-email?email=...
 *
 * Error handling:
 *   - SIGNUP_INVALID_EMAIL / SIGNUP_INVALID_PASSWORD → inline field error
 *   - SIGNUP_EMAIL_TAKEN → suggest /login or /forgot-password
 *   - SIGNUP_RATE_LIMITED → 429 banner with retry-after countdown
 *   - Network failure → generic banner
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AuthTitleBar from '../components/auth/AuthTitleBar';
import AuthBrandHero, { AUTH_LAYOUT_STYLES } from '../components/auth/AuthBrandHero';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import InlineError from '../components/shared/InlineError';
import PasswordToggle, { usePasswordVisibility } from '../components/auth/PasswordToggle';

const SCOPED_STYLES = `
.tp-auth-shell {
  display: flex; align-items: center; justify-content: center;
  min-height: 100dvh; padding: calc(var(--titlebar-h) + env(safe-area-inset-top, 0px) + 16px) 24px 48px;
  background: var(--color-background);
}
${AUTH_LAYOUT_STYLES}
/* 個資條款同意勾選框。觸控區給足 44px（HIG），label 整塊可點。 */
.tp-signup-consent {
  display: flex; align-items: flex-start; gap: 10px;
  margin: 4px 0 4px;
  font-size: var(--font-size-footnote);
  color: var(--color-muted);
}
.tp-signup-consent input {
  width: 20px; height: 20px; flex: 0 0 20px;
  margin: 12px 0 0;   /* 對齊第一行文字，同時把可點區撐到 44px 高 */
  accent-color: var(--color-accent-fill);
  cursor: pointer;
}
.tp-signup-consent label {
  position: relative; min-height: 44px; display: flex; align-items: center; flex-wrap: wrap;
  line-height: 1.6; cursor: pointer;
}
.tp-signup-consent label::before { content: ''; position: absolute; inset: 0 0 0 -30px; }
.tp-signup-consent a { position: relative; color: var(--color-accent-text); }
.tp-signup-consent a::after { content: ''; position: absolute; inset: -12px 0; }
.tp-signup-consent-hint {
  margin: -10px 0 0;
  font-size: var(--font-size-caption2);
  color: var(--color-muted);
}

.tp-auth-card {
  width: 100%; max-width: 440px;
  background: var(--color-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: 40px 36px;
  box-shadow: var(--shadow-md);
}
.tp-auth-brand {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  margin-bottom: 28px;
  font-size: var(--font-size-headline); font-weight: 800; letter-spacing: -0.02em;
}
.tp-auth-brand-dot { color: var(--color-accent-text); }
.tp-auth-headline { text-align: center; margin-bottom: 28px; }
.tp-auth-headline p {
  color: var(--color-muted);
  font-size: var(--font-size-subheadline);
  margin: 0;
}

/* .tp-form / .tp-form-row 移到 css/tokens.css；用 .tp-form--auth 拉高觸控尺寸。 */


.tp-banner {
  display: flex; gap: 12px; padding: 14px 16px;
  border-radius: var(--radius-md);
  font-size: var(--font-size-subheadline);
  line-height: 1.5;
  margin-bottom: 16px;
}
.tp-banner-error { background: var(--color-destructive-bg); color: var(--color-destructive); }
.tp-banner-warning { background: var(--color-warning-bg); color: var(--color-foreground); }
.tp-banner a { color: inherit; text-decoration: underline; font-weight: 600; }

.tp-auth-footer {
  text-align: center; margin-top: 24px;
  font-size: var(--font-size-footnote); color: var(--color-muted);
}
.tp-auth-footer a {
  color: var(--color-accent-text);
  font-weight: 600;
  text-decoration: none;
}
.tp-auth-footer a:hover { text-decoration: underline; }
`;

interface ApiError {
  error: { code: string; message: string };
}

interface SignupOk {
  ok: true;
  userId: string;
  email: string;
  requiresVerification: boolean;
  /** V2 共編：若 signup body 帶 invitationToken 且接受成功，這裡會帶 trip 資訊 */
  joinedTrip?: { id: string; title: string } | null;
  invitationError?: string | null;
}

export default function SignupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const invitationToken = params.get('invitation');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const pw = usePasswordVisibility();
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  /* 個資條款同意（owner 決策 2026-07-20）。後端 signup 也會擋 ——
   * 前端勾選框只是體驗，真正的證據是 DB 的 privacy_consent_at + 版本。 */
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'error' | 'warning'; node: React.ReactNode } | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const submissionRef = useRef(false);

  useEffect(() => {
    if (emailError) emailRef.current?.focus();
    else if (passwordError) passwordRef.current?.focus();
    else if (banner) bannerRef.current?.focus();
  }, [emailError, passwordError, banner]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submissionRef.current) return;
    if (!privacyConsent) {
      consentRef.current?.focus();
      return;
    }
    submissionRef.current = true;
    setEmailError(null);
    setPasswordError(null);
    setBanner(null);
    setSubmitting(true);
    let completed = false;

    try {
      const res = await typedApiRaw.post('/api/oauth/signup', {
        body: {
          email: email.trim(),
          password,
          displayName: displayName.trim() || undefined,
          privacyConsent,
          // V2 共編：若 URL 帶 ?invitation=xxx，server 會嘗試 accept invitation
          ...(invitationToken ? { invitationToken } : {}),
        },
      });

      if (res.ok) {
        const json = jsonData(res) as SignupOk;
        // Sending the email is best-effort; a slow mail service must not hold navigation.
        void typedApiRaw.post('/api/oauth/send-verification', { body: { email: json.email } }).catch(() => {});
        // V2 共編：若 signup 同時 accept 了 invitation → 直接帶到該 trip
        if (json.joinedTrip?.id) {
          completed = true;
          navigate(`/trips?selected=${encodeURIComponent(json.joinedTrip.id)}`);
          return;
        }
        // Signup 已建立 session；邀請未完成時回到原 token，讓邀請頁呈現實際結果並可重試。
        if (invitationToken && json.invitationError) {
          completed = true;
          navigate(`/invite?token=${encodeURIComponent(invitationToken)}`);
          return;
        }
        const checkEmailQuery = new URLSearchParams({ email: json.email });
        completed = true;
        navigate(`/signup/check-email?${checkEmailQuery.toString()}`);
        return;
      }

      const errJson = res.error as ApiError | undefined;
      const code = errJson?.error?.code ?? 'UNKNOWN';
      switch (code) {
        case 'SIGNUP_INVALID_EMAIL':
          setEmailError('電子郵件格式無效');
          break;
        case 'SIGNUP_INVALID_PASSWORD':
        case 'SIGNUP_PASSWORD_TOO_SHORT':
          setPasswordError('密碼至少 8 字元');
          break;
        case 'SIGNUP_PASSWORD_FORMAT':
          setPasswordError('密碼格式無法使用，請更換密碼後再試');
          break;
        case 'SIGNUP_EMAIL_TAKEN':
          setEmailError('此電子郵件已註冊');
          setBanner({
            kind: 'error',
            node: (
              <span>
                <a href={invitationToken ? `/login?invitation=${encodeURIComponent(invitationToken)}` : '/login'}>改用登入</a> 或{' '}
                <a href="/login/forgot">忘記密碼</a>。
              </span>
            ),
          });
          break;
        case 'SIGNUP_RATE_LIMITED': {
          const retryAfter = res.headers.get('Retry-After');
          // v2.31.58 zh-TW grammar fix（同 ForgotPasswordPage）：原本
          // `{retryAfter ?? '幾分鐘'} 秒後` 在 null 路徑 → 「請幾分鐘秒後再試」
          // 文法不通，改條件式分支。
          setBanner({
            kind: 'warning',
            node: retryAfter
              ? <span>註冊請求過多。請 {retryAfter} 秒後再試。</span>
              : <span>註冊請求過多。請幾分鐘後再試。</span>,
          });
          break;
        }
        default:
          setBanner({ kind: 'error', node: <span>註冊失敗，請稍後再試。</span> });
      }
    } catch {
      setBanner({ kind: 'error', node: <span>網路連線失敗，請檢查後再試。</span> });
    } finally {
      if (!completed) {
        submissionRef.current = false;
        setSubmitting(false);
      }
    }
  }

  return (
    <main className="tp-auth-shell" data-testid="signup-page">
      <style>{SCOPED_STYLES}</style>
      <AuthTitleBar title="建立帳號" leading={{ kind: 'back', href: invitationToken ? `/login?invitation=${encodeURIComponent(invitationToken)}` : '/login', label: '返回登入' }} split />
      <div className="tp-auth-form-side">
        <div className="tp-auth-card">
        <div className="tp-auth-brand">
          <span className="tp-auth-brand-dot" aria-hidden="true">●</span>
          <span>Tripline</span>
        </div>
        <div className="tp-auth-headline">
          <p>用電子郵件 + 密碼註冊，開始規劃你的旅行</p>
        </div>

        {banner && (
          <div
            ref={bannerRef}
            tabIndex={-1}
            className={`tp-banner tp-banner-${banner.kind}`}
            role="alert"
            data-testid={`signup-banner-${banner.kind}`}
          >
            <div>{banner.node}</div>
          </div>
        )}

        <form className="tp-form tp-form--auth" onSubmit={handleSubmit} noValidate>
          <div className="tp-form-row">
            <label htmlFor="signup-email">電子郵件</label>
            <input
              ref={emailRef}
              id="signup-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => { setEmail(e.target.value); setEmailError(null); }}
              data-testid="signup-email"
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? 'signup-email-error' : undefined}
            />
            {emailError && <div id="signup-email-error"><InlineError message={emailError} testId="signup-email-error" /></div>}
          </div>

          <div className="tp-form-row">
            <label htmlFor="signup-password">密碼</label>
            <input
              ref={passwordRef}
              id="signup-password"
              type={pw.type}
              autoComplete="new-password"
              placeholder="輸入密碼"
              minLength={8}
              required
              value={password}
              onChange={(e) => { setPassword(e.target.value); setPasswordError(null); }}
              data-testid="signup-password"
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? 'signup-password-hint signup-password-error' : 'signup-password-hint'}
            />
            <PasswordToggle {...pw.toggleProps} testId="signup-password-toggle" />
            {/* §9.3：密碼規則改常駐 helper（原只在 placeholder，打字即消失）。 */}
            <p id="signup-password-hint" className="tp-hint" data-testid="signup-password-hint">密碼至少 8 字元</p>
            {passwordError && <div id="signup-password-error"><InlineError message={passwordError} testId="signup-password-error" /></div>}
          </div>

          <div className="tp-form-row">
            <label htmlFor="signup-display-name">
              名稱 <span className="tp-hint">選填</span>
            </label>
            <input
              id="signup-display-name"
              type="text"
              autoComplete="name"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              data-testid="signup-display-name"
            />
          </div>

          <div className="tp-signup-consent">
            <input
              ref={consentRef}
              id="signup-privacy-consent"
              type="checkbox"
              checked={privacyConsent}
              onChange={(e) => setPrivacyConsent(e.target.checked)}
              data-testid="signup-privacy-consent"
              aria-describedby={!privacyConsent ? 'signup-consent-hint' : undefined}
            />
            <label htmlFor="signup-privacy-consent">
              我已閱讀並同意
              {' '}
              <a href="/privacy?from=signup" target="_blank" rel="noreferrer">個資條款與隱私權政策</a>
            </label>
          </div>

          {!privacyConsent && <p id="signup-consent-hint" className="tp-signup-consent-hint" data-testid="signup-consent-hint">請先同意個資條款與隱私權政策，才能建立帳號。</p>}

          <button
            type="submit"
            className="tp-btn tp-btn-primary tp-btn-block"
            disabled={submitting || !privacyConsent}
            aria-describedby={!privacyConsent ? 'signup-consent-hint' : undefined}
            data-testid="signup-submit"
          >
            {submitting ? '建立中…' : '建立帳號'}
          </button>
        </form>

        <div className="tp-auth-footer">
          已有帳號？<a href={invitationToken ? `/login?invitation=${encodeURIComponent(invitationToken)}` : '/login'}>直接登入</a>
        </div>
        </div>
      </div>

      <AuthBrandHero
        eyebrow="為什麼選 Tripline"
        headline={<>把每次旅程<br />留在身邊。</>}
        sub="註冊後可同步行程到所有裝置、邀請旅伴共編、儲存喜歡的景點一鍵加入下次旅程。"
        items={[
          {
            icon: (
              <>
                <path d="M21 12a9 9 0 0 1-9 9M3 12a9 9 0 0 1 9-9M21 12h-4M7 12H3M12 21v-4M12 7V3" />
                <circle cx="12" cy="12" r="4" />
              </>
            ),
            title: '跨裝置同步',
            desc: '手機看到的就是平板看到的，離線也能用。',
          },
          {
            icon: (
              <>
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="8.5" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
              </>
            ),
            title: '邀請旅伴共編',
            desc: '用一個連結把家人朋友拉進行程，不用 LINE 截圖。',
          },
          {
            icon: <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />,
            title: '我的收藏跟著你',
            desc: '看到喜歡的餐廳/景點按 ♡ 儲存，下次規劃直接拉進行程。',
          },
        ]}
        footnote="© 2026 Tripline · 由旅人為旅人打造"
      />
    </main>
  );
}
