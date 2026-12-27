import '../lib/polyfills';
import { initSentry } from '../lib/sentry';
import { flushPendingReports } from '../components/shared/ErrorPlaceholder';
import { reloadOnNewWorker } from '../lib/reloadOnNewWorker';
initSentry();

// 上線後自動送出離線暫存的錯誤回報
flushPendingReports();

if ('serviceWorker' in navigator) {
  reloadOnNewWorker(navigator.serviceWorker);
  // SW load 失敗（iOS Chrome 偶發 TypeError/SecurityError）會讓 getRegistration 或
  // reg.update() reject。沒 catch 會 bubble 成 unhandled rejection 進 Sentry。
  // 真實 user 沒 functional impact（SW 是 enhancement），靜默吞 reject。
  navigator.serviceWorker
    .getRegistration()
    .then((reg) => {
      if (reg) return reg.update();
    })
    .catch(() => {});
}

import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';
import { ErrorBoundary } from '../components/shared/ErrorBoundary';
import { NewTripProvider } from '../contexts/NewTripContext';
import { LargeTitleProvider } from '../contexts/LargeTitleContext';
import { ActiveTripProvider } from '../contexts/ActiveTripContext';
import TripPageHost from '../components/trip/TripPageHost';
import AccountSheet from '../components/shell/AccountSheet';
import { AccountSheetProvider, useAccountSheet } from '../contexts/AccountSheetContext';
import { RefreshProvider } from '../contexts/RefreshContext';
import { InsideShell } from '../contexts/InsideShellContext';
import { SheetPane, SheetBackground, SheetRouteProvider, useBackgroundLocation, useSheetRoute } from '../contexts/SheetRouteContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { activeNavItem } from '../components/shell/navItems';
import { legacyAddStopTarget } from '../lib/sheetRoutes';
import { rememberBranchLocation } from '../lib/branchMemory';
import { Suspense, StrictMode, useEffect, useRef, type ReactNode } from 'react';
import { useDarkMode } from '../hooks/useDarkMode';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { useGlobalShortcuts } from '../lib/globalShortcuts';
import ToastContainer from '../components/shared/Toast';
import { OfflineQueueStatus } from '../components/OfflineQueueStatus';
import { useNotAdoptedToast } from '../hooks/useNotAdoptedToast';
import { useOfflineAccessToast } from '../hooks/useOfflineAccessToast';
import { useQueueAccountResume } from '../hooks/useQueueAccountResume';
import { useStoredLoginCheck } from '../hooks/useStoredLoginCheck';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedEditsOwner } from '../hooks/useUnsavedEditsOwner';
import { getOfflineQueue } from '../lib/offline';

/**
 * v2.31.25 fix #126: dark mode init root-level component。
 * useDarkMode 之前只在 ThemeToggle / TripPage / GlobalMapPage 三處 mount，
 * user 切「深」模式後切到 /trips /bot /favorites /explore 等 page，
 * body.dark class 不會被 set → page bg 還是 light（localStorage 已存「dark」但 class 沒同步）。
 * 把 hook mount 在 app root 確保每次 page mount 都 init body.dark。
 */
function DarkModeInit() {
  useDarkMode();
  return null;
}

import '../../css/tokens.css';
import { lazyWithRetry, setReloadNotice } from '../lib/lazyWithRetry';
import ReloadToContinue from '../components/shared/ReloadToContinue';

// AdminPage removed 2026-04-26 (PR-O) — admin 共編管理拆進每個 trip 的
// OverflowMenu →「共編設定」(現為 CollabPage 獨立頁)，一般 user 也可管自己 owner
// 行程。/admin 維持 backward-compat redirect 到 /trips。
// ManagePage removed 2026-04-26 — /manage now redirects to /bot.
// TripPage is no longer a route component — it's embedded inside TripsListPage
// when /trips?selected=X. Direct /trip/:tripId index URLs redirect to /trips via
// TripIndexRedirect. /trip/:tripId/map remains a full-bleed MapPage route.
// v2.10 Wave 1：StopDetailPage 移除（PR2 後 list 不再連到，這裡保留 URL
// backward-compat：/trip/:id/stop/:eid → /trips?selected=:id&focus=:eid，
// 供舊分享 link 仍能 land）。MapPage 仍可走 /trip/:id/stop/:eid/map。
const TripLayout = lazyWithRetry(() => import('../pages/TripLayout'));
// rev2 owner 2026-07-18「6 條全接」：桌機右欄操作堆疊 host（pathless layout route，
// 包住 6 條操作路由；桌機 3 欄詳情+右欄 panel、手機整頁）。
const TripStackLayout = lazyWithRetry(() => import('../pages/TripStackLayout'));
const MapPage = lazyWithRetry(() => import('../pages/MapPage'));
const BotPage = lazyWithRetry(() => import('../pages/BotPage'));
const MyBotDetailPage = lazyWithRetry(() => import('../pages/MyBotDetailPage'));
const ConnectBotPage = lazyWithRetry(() => import('../pages/ConnectBotPage'));
const GlobalMapPage = lazyWithRetry(() => import('../pages/GlobalMapPage'));
const ExpensePage = lazyWithRetry(() => import('../pages/ExpensePage'));
const ExpenseConflictsPage = lazyWithRetry(() => import('../pages/ExpenseConflictsPage'));
const ExplorePage = lazyWithRetry(() => import('../pages/ExplorePage'));
// poi-favorites-rename: 「收藏」primary nav (/favorites)
const PoiFavoritesPage = lazyWithRetry(() => import('../pages/PoiFavoritesPage'));
const LoginPage = lazyWithRetry(() => import('../pages/LoginPage'));
const SignupPage = lazyWithRetry(() => import('../pages/SignupPage'));
const EmailVerifyPendingPage = lazyWithRetry(() => import('../pages/EmailVerifyPendingPage'));
const ForgotPasswordPage = lazyWithRetry(() => import('../pages/ForgotPasswordPage'));
const ResetPasswordPage = lazyWithRetry(() => import('../pages/ResetPasswordPage'));
const VerifyEmailPage = lazyWithRetry(() => import('../pages/VerifyEmailPage'));
const DeveloperAppsPage = lazyWithRetry(() => import('../pages/DeveloperAppsPage'));
const DeveloperAppEditPage = lazyWithRetry(() => import('../pages/DeveloperAppEditPage'));
const DeveloperAppNewPage = lazyWithRetry(() => import('../pages/DeveloperAppNewPage'));
const SessionsPage = lazyWithRetry(() => import('../pages/SessionsPage'));
const SessionDetailPage = lazyWithRetry(() => import('../pages/SessionDetailPage'));
// Section 2 (terracotta-account-hub-page) — unified Account hub + sub-settings
const AccountPage = lazyWithRetry(() => import('../pages/AccountPage'));
const AppearanceSettingsPage = lazyWithRetry(() => import('../pages/AppearanceSettingsPage'));
const ChangePasswordPage = lazyWithRetry(() => import('../pages/ChangePasswordPage'));
const ConsentPage = lazyWithRetry(() => import('../pages/ConsentPage'));
const OauthAuthorizePage = lazyWithRetry(() => import('../pages/OauthAuthorizePage'));
const TripsListPage = lazyWithRetry(() => import('../pages/TripsListPage'));
const InvitePage = lazyWithRetry(() => import('../pages/InvitePage'));
// v2.18.0:共編 sheet 升格獨立頁面
const CollabPage = lazyWithRetry(() => import('../pages/CollabPage'));
const EditTripPage = lazyWithRetry(() => import('../pages/EditTripPage'));
const NewTripPage = lazyWithRetry(() => import('../pages/NewTripPage'));
// 未登入首頁。已登入者由 LandingPage 內部導向 /trips。
const LandingPage = lazyWithRetry(() => import('../pages/LandingPage'));
// 隱私權政策。Google Play 送審欄位與審核員都用**未登入**狀態開啟，
// 且 SignupPage 的同意勾選框、AccountPage 入口、Flutter 註冊畫面都指向這裡。
const PrivacyPage = lazyWithRetry(() => import('../pages/PrivacyPage'));
const EntryActionPage = lazyWithRetry(() => import('../pages/EntryActionPage'));
const AddStopPage = lazyWithRetry(() => import('../pages/AddStopPage'));
// poi-favorites-rename: poi_favorites universal pool → 加入行程 fast-path page
const AddPoiFavoriteToTripPage = lazyWithRetry(() => import('../pages/AddPoiFavoriteToTripPage'));
// v2.26.0: 編輯 entry 全頁 form (起訖時間 + 從上一站移動方式 + 備註)
const EditEntryPage = lazyWithRetry(() => import('../pages/EditEntryPage'));
// v2.31.0: AI 健檢全頁 (severity-grouped findings, polling pending state)
const TripHealthCheckPage = lazyWithRetry(() => import('../pages/TripHealthCheckPage'));
const TripNotesPage = lazyWithRetry(() => import('../pages/TripNotesPage'));
const TripHistoryPage = lazyWithRetry(() => import('../pages/TripHistoryPage'));
const ShareLinksPage = lazyWithRetry(() => import('../pages/ShareLinksPage'));
const TripPrintPage = lazyWithRetry(() => import('../pages/TripPrintPage'));
// v2.39.0: 無登入公開分享頁 /s/:token（不呼叫 useRequireAuth）
const TripSharePage = lazyWithRetry(() => import('../pages/TripSharePage'));

const FALLBACK_STYLE = { padding: '2rem', textAlign: 'center' as const };

/** 相容舊版 ?trip=xxx query string，轉為 /trips?selected=xxx route。
 *  v2.31.59 fix：原本 fallback 寫死 'okinawa-trip-2026-Ray'（admin 的 trip），
 *  其他 user 走 unknown route 會被 redirect 到非自己的 trip → 403。
 *  改成沒 valid ?trip= 就回 /trips（無 selected param 讓 TripsListPage
 *  fallback 到 user 最新編輯 trip 或顯示 empty state）。 */
function LegacyRedirect() {
  const { search, hash } = useLocation();
  const params = new URLSearchParams(search);
  const queryTrip = params.get('trip');
  if (queryTrip && /^[\w-]+$/.test(queryTrip)) {
    params.delete('trip');
    params.set('selected', queryTrip);
    return <Navigate to={`/trips?${params.toString()}${hash}`} replace />;
  }
  return <Navigate to="/trips" replace />;
}

/** /trip/:tripId index → /trips?selected=:tripId（unified URL pattern）*/
function TripIndexRedirect() {
  const { tripId } = useParams<{ tripId: string }>();
  const { search, hash } = useLocation();
  const incoming = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  // Forward existing query params (?sheet=map etc) onto the new URL
  incoming.set('selected', tripId ?? '');
  return <Navigate to={`/trips?${incoming.toString()}${hash}`} replace />;
}

/** v2.10 Wave 1: /trip/:tripId/stop/:entryId → /trips?selected=:tripId&focus=:entryId
 *
 * StopDetailPage 已刪。舊分享 link 仍 land 在 trip 詳情頁，TripPage 讀 ?focus=:eid
 * 捲到該 entry、TimelineRail 依同一個 param 展開 inline 明細 —— deep-link 到此完成。
 *
 * v2.55.78 更正：原註解寫「+ 開 StopLightbox」，但 codebase 從來沒有 focus →
 * setLightboxOpen 的路徑（?focus 只展開 inline，見 TripPage.tsx 的 ?focus 處理），
 * 那句一直是假的。StopLightbox 本身也已移除（見 DESIGN.md Allowed Modal Components）。
 * 依 DESIGN.md「想 deep-link 給隊友看『我在這個畫面』→ 全頁」，展開的 inline 明細
 * 就是正解，不該是 modal。 */
function StopDetailRedirect() {
  const { tripId, entryId } = useParams<{ tripId: string; entryId: string }>();
  const params = new URLSearchParams();
  params.set('selected', tripId ?? '');
  if (entryId) params.set('focus', entryId);
  return <Navigate to={`/trips?${params.toString()}`} replace />;
}

function LegacyAddStopRedirect() {
  const { pathname, search } = useLocation();
  return <Navigate to={legacyAddStopTarget(pathname, search) ?? '/trips'} replace />;
}

/**
 * AccountModalRoutes — W1 帳號 sheet 的 modal-route wrapper。
 *
 * render-prop 讓整個 route table **原地不動**（只包開頭/結尾兩處），同時能注入 location：
 * sheet 開啟時主 <Routes> render 背景 location（bg）→ 背景頁全程 mounted 在 overlay 之下；
 * overlay 另開一組 <Routes> render 帳號頁（AccountSheet 內包 SheetModeProvider → shell-less）。
 * 判定：flag(open) ＋ path 以 /account 開頭。子頁普通 <Link> 因 path 仍 /account/* 而留在
 * sheet 內。deep-link（無 flag）→ 主 <Routes> 直接 render /account 全頁（fallback）。
 */
function AccountModalRoutes({ children }: { children: (loc: ReturnType<typeof useLocation>) => ReactNode }) {
  const location = useBackgroundLocation();
  const { open, bg, closeSheet } = useAccountSheet();
  const showSheet = open && location.pathname.startsWith('/account');
  // 只在「從 /account **離開**到非 account」時收掉 flag（back button）。用 prevPath 判方向 ——
  // 開啟過程（/trips → /account）的中間 render（open 已 true、path 還沒切到 /account）不能誤觸關閉，
  // 否則 sheet 一開就被關掉（實測 bug）。
  const prevPathRef = useRef(location.pathname);
  useEffect(() => {
    const wasAccount = prevPathRef.current.startsWith('/account');
    const isAccount = location.pathname.startsWith('/account');
    if (open && wasAccount && !isAccount) closeSheet();
    prevPathRef.current = location.pathname;
  }, [location.pathname, open, closeSheet]);
  return (
    <>
      {children(showSheet ? (bg ?? location) : location)}
      {showSheet && (
        <AccountSheet>
          <Suspense fallback={null}>
            <Routes>
              <Route path="/account" element={<AccountPage />} />
              <Route path="/account/appearance" element={<AppearanceSettingsPage />} />
              <Route path="/account/notifications" element={<Navigate to="/account" replace />} />
              <Route path="/account/sessions" element={<SessionsPage />} />
              <Route path="/account/sessions/:sid" element={<SessionDetailPage />} />
              <Route path="/account/password" element={<ChangePasswordPage />} />
              <Route path="/account/connected-apps" element={<Navigate to="/bot" replace />} />
              <Route path="/account/access-tokens/new" element={<Navigate to="/bot/connect" replace />} />
              <Route path="/account/access-tokens/*" element={<Navigate to="/bot" replace />} />
              <Route path="/settings/appearance" element={<AppearanceSettingsPage />} />
              <Route path="/settings/notifications" element={<Navigate to="/account" replace />} />
              <Route path="/settings/sessions" element={<SessionsPage />} />
              <Route path="/settings/sessions/:sid" element={<SessionDetailPage />} />
              <Route path="/settings/connected-apps" element={<Navigate to="/bot" replace />} />
            </Routes>
          </Suspense>
        </AccountSheet>
      )}
    </>
  );
}

/**
 * BranchLocationTracker — 每次 location 變更記住當前 primary branch 的完整位置
 * （W1 per-branch stack；nav 元件切 tab 時 navigate 到記住位置）。mount 於 app root、return null。
 */
function BranchLocationTracker() {
  const location = useBackgroundLocation();
  useEffect(() => {
    const active = activeNavItem(location.pathname);
    if (active) {
      rememberBranchLocation(active.key, location.pathname + location.search + location.hash);
    }
  }, [location.pathname, location.search, location.hash]);
  return null;
}

/**
 * KeyboardInsetTracker — 全站掛一次 useKeyboardInset（app root、return null）。
 * #1140 item 10：讓「軟鍵盤彈出 → 收 root tab（`data-kb-open`）＋ 設 `--kb-inset`」對所有頁面
 * 生效。
 */
function KeyboardInsetTracker() {
  useKeyboardInset();
  useGlobalShortcuts(); // 全域快捷鍵（#1697）同樣全站掛一次
  return null;
}

function OfflineQueueStatusHost() {
  useOfflineAccessToast();
  useNotAdoptedToast();
  useStoredLoginCheck();
  useQueueAccountResume();
  const { user } = useCurrentUser();
  return <OfflineQueueStatus queue={getOfflineQueue()} userId={user === undefined ? undefined : user?.id ?? null} />;
}

function UnsavedEditsOwner() {
  const { user } = useCurrentUser();
  useUnsavedEditsOwner(user === undefined ? undefined : user?.id ?? null);
  return null;
}

/** DocumentTitleTracker — 全站掛一次 useDocumentTitle（#1696）。需在 ActiveTripProvider 內。 */
function DocumentTitleTracker() {
  useDocumentTitle();
  return null;
}

function StopSheet() {
  const { action } = useParams<{ action: string }>();
  return action === 'move' || action === 'copy' ? <EntryActionPage action={action} /> : <EditEntryPage />;
}

function SheetRoutes() {
  const sheet = useSheetRoute()?.sheet;
  if (!sheet) return null;
  return (
    <InsideShell kind="sheet">
    <Suspense fallback={null}>
      <Routes location={sheet}>
        <Route path="/trips/new" element={<NewTripPage />} />
        <Route path="/trip/:tripId/edit" element={<EditTripPage />} />
        <Route path="/trip/:tripId/add-stop" element={<AddStopPage />} />
        <Route path="/trip/:tripId/stop/:entryId/:action" element={<StopSheet />} />
        <Route path="/trip/:tripId/expense/conflicts" element={<ExpenseConflictsPage />} />
        <Route path="/developer/apps/:clientId/edit" element={<DeveloperAppEditPage />} />
      </Routes>
    </Suspense>
    </InsideShell>
  );
}

setReloadNotice(ReloadToContinue);

const el = document.getElementById('reactRoot');
if (el) {
  // Reuse existing root on Vite HMR to avoid "createRoot on same container" error
  const existingRoot = (el as unknown as { _reactRoot?: ReturnType<typeof createRoot> })._reactRoot;
  const root = existingRoot ?? createRoot(el);
  (el as unknown as { _reactRoot: typeof root })._reactRoot = root;

  // Data router lets edit sessions block internal navigation, including browser Back.
  // The existing descendant Routes keep account-sheet background-location behavior.
  const router = createBrowserRouter([{ path: '*', element: (
          <AccountSheetProvider>
          <DarkModeInit />
          <OfflineQueueStatusHost />
          <UnsavedEditsOwner />
          <ToastContainer />
          <SheetRouteProvider>
          <BranchLocationTracker />
          <KeyboardInsetTracker />
          <ActiveTripProvider>
          <DocumentTitleTracker />
          <NewTripProvider>
          <RefreshProvider>
          <LargeTitleProvider>
          {/* owner 2026-07-21 回報 #2「開關第三欄面板會刷新第二欄」修復：TripPageHost
              必須是整個 route table 的祖先（不是子路由），路由在 /trips?selected=X ↔
              /trip/:id/{notes|...} 之間切換時它才不會被牽連著 unmount —— 見
              src/components/trip/TripPageHost.tsx 檔頭註解。 */}
          <SheetBackground>
          <TripPageHost>
          <Suspense fallback={<div style={FALLBACK_STYLE}>載入中…</div>}>
            <AccountModalRoutes>{(mainLocation) => (
            <Routes location={mainLocation}>
              {/* `/` 改指向未登入首頁。改版前落到 path="*" → LegacyRedirect → /trips → /login，
                  訪客永遠看不到這個 app 在做什麼。已登入者由 LandingPage 導回 /trips。 */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/admin" element={<Navigate to="/trips" replace />} />
              <Route path="/admin/" element={<Navigate to="/trips" replace />} />
              <Route path="/manage" element={<Navigate to="/bot" replace />} />
              <Route path="/manage/" element={<Navigate to="/bot" replace />} />
              <Route path="/chat" element={<Navigate to="/bot" replace />} />
              <Route path="/chat/" element={<Navigate to="/bot" replace />} />
              <Route path="/bot" element={<BotPage />} />
              <Route path="/bot/:kind/:id" element={<MyBotDetailPage />} />
              <Route path="/bot/connect" element={<ConnectBotPage />} />
              <Route path="/map" element={<GlobalMapPage />} />
              <Route path="/expense" element={<ExpensePage />} />
              <Route path="/explore" element={<ExplorePage />} />
              {/* poi-favorites-rename: PoiFavoritesPage primary nav route */}
              <Route path="/favorites" element={<PoiFavoritesPage />} />
              {/* poi-favorites-rename: poi_favorites → trip fast-path page (D-C1 + D-C2)，4-field 純時間驅動 */}
              <Route path="/favorites/:id/add-to-trip" element={<AddPoiFavoriteToTripPage />} />
              {/* v2.23.8: direct-mode add-to-trip — Explore POI 不需先收藏，query params 帶 POI 進來 */}
              <Route path="/add-to-trip" element={<AddPoiFavoriteToTripPage />} />
              {/* 未登入可讀 —— 不可放進需要 auth 的區塊 */}
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/signup/check-email" element={<EmailVerifyPendingPage />} />
              <Route path="/login/forgot" element={<ForgotPasswordPage />} />
              <Route path="/auth/password/reset" element={<ResetPasswordPage />} />
              {/* v2.33.59 round 13 H2: email-link landing page (auto-POST verify) */}
              <Route path="/auth/verify-email" element={<VerifyEmailPage />} />
              {/* v2.39.0: 無登入公開分享頁 — token 不可猜，TripSharePage 不呼叫 useRequireAuth */}
              <Route path="/s/:token" element={<TripSharePage />} />
              <Route path="/settings/connected-apps" element={<Navigate to="/bot" replace />} />
              <Route path="/developer/apps" element={<DeveloperAppsPage />} />
              {/* 2026-05-03 modal-to-fullpage migration: create-app modal → /developer/apps/new */}
              <Route path="/developer/apps/new" element={<DeveloperAppNewPage />} />
              <Route path="/settings/sessions" element={<SessionsPage />} />
              <Route path="/settings/sessions/:sid" element={<SessionDetailPage />} />
              {/* Section 2 (terracotta-account-hub-page) routes */}
              <Route path="/account" element={<AccountPage />} />
              <Route path="/account/appearance" element={<AppearanceSettingsPage />} />
              <Route path="/account/notifications" element={<Navigate to="/account" replace />} />
              {/* v2.32.4 cross-prefix aliases: account hub 用 /account/*, sessions/connected-apps
                  歷史在 /settings/*。User 直接打 URL 或舊書籤可能用任一 prefix → 兩個都 valid。 */}
              <Route path="/account/sessions" element={<SessionsPage />} />
              <Route path="/account/sessions/:sid" element={<SessionDetailPage />} />
              <Route path="/account/password" element={<ChangePasswordPage />} />
              <Route path="/account/connected-apps" element={<Navigate to="/bot" replace />} />
              <Route path="/account/access-tokens/new" element={<Navigate to="/bot/connect" replace />} />
              <Route path="/account/access-tokens/*" element={<Navigate to="/bot" replace />} />
              <Route path="/settings/appearance" element={<AppearanceSettingsPage />} />
              <Route path="/settings/notifications" element={<Navigate to="/account" replace />} />
              <Route path="/oauth/consent" element={<ConsentPage />} />
              {/* 新 api 的第一方 App「瀏覽器登入」授權頁（登入＋一鍵繼續） */}
              <Route path="/oauth/authorize" element={<OauthAuthorizePage />} />
              <Route path="/invite" element={<InvitePage />} />
              <Route path="/trips" element={<TripsListPage />} />
              {/* 只做轉址的放在 TripLayout 外：放裡面會先抓一次行程，轉到 /trips 後 TripPage 又抓一次。 */}
              <Route path="/trip/:tripId" element={<TripIndexRedirect />} />
              <Route path="/trip/:tripId/stop/:entryId" element={<StopDetailRedirect />} />
              <Route path="/trip/:tripId/add-entry" element={<LegacyAddStopRedirect />} />
              <Route path="/trip/:tripId/add-custom-stop" element={<LegacyAddStopRedirect />} />
              <Route path="/trip/:tripId/stop/0/change-poi" element={<LegacyAddStopRedirect />} />
              <Route path="/trip/:tripId/expense" element={<ExpensePage />} />
              <Route path="/trip/:tripId" element={<TripLayout />}>
                <Route path="map" element={<MapPage />} />
                <Route path="stop/:entryId/map" element={<MapPage />} />
                {/* v2.36.0 列印文件 — 資料驅動全展開文件（取代 usePrintMode 收合列印） */}
                <Route path="print" element={<TripPrintPage />} />
                <Route path="notes/:section?" element={<TripNotesPage />} />
                <Route path="collab" element={<CollabPage />} />
                <Route path="health" element={<TripHealthCheckPage />} />
                {/* rev2 owner 2026-07-18「6 條全接」：6 條操作路由包進 TripStackLayout。
                  * 桌機 → 右欄 bare panel 疊在中欄行程詳情上（‹ 前一頁 / ✕ 整個關閉）；
                  * 手機 → 各頁整頁（OperationShell inStack=false，既有行為）。
                  * v2.57.x：異動紀錄與分享連結也在本 layout（owner 2026-07-21
                  * 「桌機三欄 shell panel 化」）—— 原本是 TripLayout 直接子路由，獨立整頁
                  * AppShell，導覽過去會讓中欄（含 header）整個被換掉；遷入後改用 OperationShell
                  * bare panel，中欄行程詳情（含新補的 TitleBar）保留。 */}
                <Route element={<TripStackLayout />}>
                  <Route path="stop/:entryId/copy" element={<SheetPane />} />
                  <Route path="stop/:entryId/move" element={<SheetPane />} />
                  <Route path="stop/:entryId/change-poi" element={<SheetPane />} />
                  <Route path="stop/:entryId/places" element={<SheetPane />} />
                  <Route path="stop/:entryId/place-info" element={<SheetPane />} />
                  <Route path="stop/:entryId/edit" element={<SheetPane />} />
                  <Route path="history" element={<TripHistoryPage />} />
                  <Route path="share" element={<ShareLinksPage />} />
                </Route>
              </Route>
              <Route path="*" element={<LegacyRedirect />} />
            </Routes>
            )}</AccountModalRoutes>
          </Suspense>
          </TripPageHost>
          </SheetBackground>
          <SheetRoutes />
          </LargeTitleProvider>
          </RefreshProvider>
          </NewTripProvider>
          </ActiveTripProvider>
          </SheetRouteProvider>
          </AccountSheetProvider>
  ) }]);

  root.render(
    <StrictMode>
      <ErrorBoundary>
        <RouterProvider router={router} />
      </ErrorBoundary>
    </StrictMode>
  );
}
