# web 頁面完整清單與 mock 場景對照（HIG 取證用）

**目前數字**（#1568 彙整，以 `SCENES` 與路由表為準）：251 個場景、1504 張截圖（2026-12-26 編輯地點資訊時旅伴改了同一項會先問，新增 `trip-stop-place-info-conflict` 場景，#1953；2026-12-26 景點被換掉的備註可以存到新景點、頁面載入失敗保留導覽，新增 `trip-stop-note-replaced-long`、`trip-stop-note-replace-ask`、`trip-reload-unsaved-long` 場景，#1937；2026-12-26 寫備註時景點被換掉可以拿回原文、有未儲存修改時不自動重新載入，新增 `trip-stop-note-replaced`、`trip-reload-unsaved` 場景，#1937；2026-12-25 停留點離開後沒存到可以回去處理，新增 `trip-stop-time-conflict`、`trip-stop-unsaved-notice` 場景，#1937；2026-12-25 停留點的離線修改也用同步衝突，新增 `trip-detail-conflicts`、`popup-stop-conflicts` 場景，#1909；2026-12-25 移除通知設定，`/account/notifications` 與 `/settings/notifications` 改為轉址，刪除 `account-notifications` 場景，#1932；2026-12-25 編輯停留點與交通方式改成按 ✓ 才存，新增 `trip-stop-edit-conflict` 場景，#1909；2026-12-25 檢視成員直接開編輯行程、移動與複製停留點只看到說明，新增 `trip-edit-viewer`、`trip-stop-move-viewer` 場景，#1908；2026-12-25 地點搜尋改成按「搜尋」才查，新增 `trip-add-stop-unsent` 場景，#1935；2026-12-25 審查修正，新增 `explore-region-changed`、`expense-delete-failed`、`trip-notes-reorder-failed`、`trip-share-action-failed`、`trip-add-stop-viewer`、`trip-stop-places-failed`、`popup-pdf-without-notes` 場景，#1908；2026-12-25 全部重拍，刪除沒人用的 `TripDatePicker`，#1923；2026-12-24 分享連結改整頁、分帳成員與幣別改視窗，新增 `/trip/:tripId/share`、5 個 `trip-share-*`、`popup-share-link-menu`、`expense-member-viewer` 場景，移除 `popup-share-link-modal`、`popup-trip-date-picker` 與彈出層 `ShareLinkModal`，#1922；2026-12-24 健檢改整頁、國家與公開確認、切換行程改視窗、地圖控制項合成膠囊，新增 `trip-health-report`、`trip-health-no-findings`、`pad-trip-health-report`、`trip-edit-countries`、`trip-edit-publish`、`trip-switcher`、`trip-detail-long-title` 場景，#1922；2026-12-24 收藏改成清單，新增 `favorites-pages`、`favorites-selecting`、`popup-favorites-filter`、`popup-favorites-sort-menu`、`popup-favorite-row-menu` 場景與彈出層 `FavoritesFilterSheet`，#1921；2026-12-24 編輯地點資訊與換景點，新增 `/trip/:tripId/stop/:entryId/place-info`、5 個 `trip-stop-change-poi-*`／`trip-stop-add-alternate`、2 個 `trip-stop-place-info*`、`trip-stop-places-viewer` 與 `popup-place-info-discard` 場景，#1930；2026-12-24 異動紀錄、裝置詳情、編輯與停用 OAuth 應用，新增 21 個場景，#1918、#1928、#1927；2026-12-24 新增停留點改成一個視窗，新增 7 個 `trip-add-stop-*` 與 `popup-add-stop-discard` 場景，移除 `trip-add-entry`、`trip-add-custom-stop`，`add-entry`、`add-custom-stop`、`stop/0/change-poi` 改為轉址，#1916；2026-12-24 交通方式與行程筆記改用新視窗，新增 5 個 `trip-notes-*`、4 個 `popup-travel-*`、11 個 `popup-note-*` 場景與彈出層 `NoteSheet`，#1919；2026-12-24 停留點卡片，新增 `trip-stop-expanded`、`trip-stop-expanded-viewer`、`trip-stop-time-edit`、`trip-stop-note-failed` 場景，#1933；2026-12-24 分帳表單改用共用視窗，新增 12 個 `expense-*`、`popup-expense-*`、`popup-repayment-fix` 場景，衝突待處理補上場景，#1920；2026-12-24 共用搜尋欄，新增 `trips-list-search`、`favorites-search`、`explore-search`、`trip-switcher-search` 場景，#1914；2026-12-24 iPad 直橫版面，新增 9 個 `pad-` 場景，#1926；2026-12-24 健檢列出已歇業與缺少資料的景點，新增 3 個 `trip-health-*` 場景，#1929；2026-12-24 地圖標記合併，新增 3 個用假 Google 地圖的 `trip-map-merged*` 場景，#1931；2026-11-08 扣除隨 Google 登入移除的 `/auth/callback`／`auth-callback`，#1643；2026-12-11 聊天退場，`chat` 換成 `bot`、移除兩個 AI 同意彈出層場景，#1791；2026-12-12 AI 閘門退場，刪除 `AiConsentSheet`、`AiDataConsentSheet` 兩個元件，#1793；2026-12-12 已排除項目退場，刪除 `NoteAiExclusionsDialog` 與 `popup-note-ai-exclusions-dialog` 場景；2026-12-12 接上新的 Bot，新增 `/bot/connect` 與 12 個場景，移除存取權杖建立表單與明文對話框的 3 個場景，#1799；2026-12-12 存取權杖與已連結的應用程式移到 Bot 分頁的「我的 Bot」，舊頁改為轉址，刪除 `account-connected-apps`、`account-access-tokens`、`account-access-tokens-guide` 場景，新增 `bot-*` 詳情與狀態場景及 `popup-bot-revoke-confirm`，#1798；2026-12-14 接上新的 Bot 只講操作，刪除 `bot-guide-open`、`bot-connect-audience` 場景，#1817；2026-12-20 分帳 tab 外殼，新增 `/expense`、`/trip/:tripId/expense` 與 `expense`、`expense-no-trips` 場景，#1847；2026-12-20 分帳的衝突待處理新增 `/trip/:tripId/expense/conflicts`（缺口），#1846；2026-12-20 帳本、明細、分帳成員與記支出 sheet、⋯ 選單，新增 `expense-ledger`、`expense-detail`、`expense-members`、`expense-member-edit`、`popup-expense-sheet`、`popup-expense-menu` 場景，#1850；2026-12-20 結算與還款，新增 `expense-settle`、`expense-settle-combined`、`popup-repayment-sheet` 場景，#1851；2026-12-20 分帳「⋯」加入幣別與匯率，新增 `expense-currencies` 場景，#1827 審查修正）；路由表 71 條：已取證 52、已排除 18、缺口 1；彈出層 22 個：已取證 19、缺口 3。逐項對照與覆蓋率見 review 報告文末「覆蓋率」。

來源：flutter#531、trip-planner#1564。日期：2026-11-04，依 `src/entries/appRoutes.tsx` 的路由表產生。

## 狀態說明
- **已取證**：已有 `tests/e2e/hig-scene-fixtures.js` 的場景，手機寬與桌機寬、淺色與深色各一張截圖（`popup-trip-sheet` 只有桌機寬）。**不代表每張圖都逐張看過**：看過與沒看的清單在 `2026-11-04-hig-web-screenshot-review.md` 開頭的「web 取證的缺口與現況」。
- **部分**：該頁只在別的場景裡當背景出現，沒有自己的取證。
- **未取證**／**缺口**：沒有場景；欄位內寫原因（路由是「尚未造」，彈出層是「使用者走不到，造不出真實狀態」）。
- **已排除**：不是畫面（純轉址）或不在 HIG 比對範圍，附理由。
- **mock 場景**：能用 Playwright 加 API mock 開出該畫面的場景。`既有 e2e` 欄列出已有 e2e 規格提到該路徑的檔案數，只是起點。路由別名（`/settings/*`）與 `/account/*` 是同一個元件，只取證一次。
- 守門：`tests/unit/hig-page-inventory.test.ts` 比對路由表，新增路由未登記會變紅。

## 路由

| 路由 | 元件 | 狀態 | 既有 e2e（檔案數） | mock 場景 |
|---|---|---|---|---|
| `/account` | AccountPage | 已取證 | 12 | account |
| `/account/appearance` | AppearanceSettingsPage | 已取證 | 3 | account-appearance |
| `/account/notifications` | Navigate | 已排除（轉址到 `/account`，不是畫面，#1932） | 0 | — |
| `/account/sessions` | SessionsPage | 已取證 | 5 | account-sessions |
| `/account/sessions/:sid` | SessionDetailPage | 已取證（#1928 裝置詳情） | 0 | account-session-detail、account-session-current（目前這台）、account-session-gone（已登出）、account-session-error（載入失敗）、popup-session-revoke（輸入密碼）、popup-session-revoke-wrong（密碼不正確）、popup-session-revoke-limited（限流）、popup-session-revoke-failed（失敗）、popup-session-revoke-no-password（沒有密碼） |
| `/account/password` | ChangePasswordPage | 已取證 | 0 | change-password、change-password-current-invalid、change-password-too-short、change-password-same、change-password-rate-limited、change-password-success（要旗標，走埠 3001 的建置） |
| `/account/connected-apps` | Navigate | 已排除（純轉址到 `/bot`，不是畫面，#1798） | 3 | — |
| `/account/access-tokens/new` | Navigate | 已排除（純轉址到 `/bot/connect`，不是畫面，#1799） | 1 | — |
| `/account/access-tokens/*` | Navigate | 已排除（純轉址到 `/bot`，不是畫面，#1798） | 1 | — |
| `/settings/appearance` | AppearanceSettingsPage | 已取證（路由別名，同元件） | 0 | account-appearance（同一元件，未另開場景） |
| `/settings/notifications` | Navigate | 已排除（轉址到 `/account`，不是畫面，#1932） | 0 | — |
| `/settings/sessions` | SessionsPage | 已取證（路由別名，同元件） | 4 | account-sessions（同一元件，未另開場景） |
| `/settings/sessions/:sid` | SessionDetailPage | 已取證（路由別名，同元件） | 0 | account-session-detail（同一元件，未另開場景） |
| `/settings/connected-apps` | Navigate | 已排除（純轉址到 `/bot`，不是畫面，#1798） | 1 | — |
| `/` | LandingPage | 已取證 | 0 | landing |
| `/admin` | Navigate | 已排除（純轉址，不是畫面） | 0 | — |
| `/admin/` | Navigate | 已排除（純轉址，不是畫面） | 0 | — |
| `/manage` | Navigate | 已排除（純轉址，不是畫面） | 0 | — |
| `/manage/` | Navigate | 已排除（純轉址，不是畫面） | 0 | — |
| `/chat` | Navigate | 已排除（純轉址到 `/bot`，不是畫面） | 0 | — |
| `/chat/` | Navigate | 已排除（純轉址到 `/bot`，不是畫面） | 0 | — |
| `/bot` | BotPage | 已取證 | 6 | bot（我的 Bot 清單）、bot-empty（空清單）、bot-logged-out（未登入） |
| `/bot/:kind/:id` | MyBotDetailPage | 已取證（#1798） | 1 | bot-token-detail、bot-token-expiring（即將到期）、bot-oauth-detail、popup-bot-revoke-confirm（撤銷確認） |
| `/bot/connect` | ConnectBotPage | 已取證（#1799 接上新的 Bot，逐步流程） | 6 | bot-connect-mode、bot-connect-oauth、bot-connect-scopes、bot-connect-scopes-write、bot-connect-trips、bot-connect-details、bot-connect-done、bot-connect-recreate、bot-connect-recreate-done、popup-bot-connect-leave（放棄這次設定？）、popup-bot-connect-revoke-old（撤銷舊權杖確認） |
| `/map` | GlobalMapPage | 已取證（場景限制：地圖被擋，畫面是「地圖暫停服務」，不是真實地圖） | 9 | map、trip-switcher（切換行程視窗）、trip-switcher-search（切換行程的搜尋） |
| `/expense` | ExpensePage | 已取證（#1847 分帳 tab 外殼；有行程時轉到目前行程的分帳） | 1 | expense-no-trips（沒有任何行程時的建立引導） |
| `/trip/:tripId/expense` | ExpensePage | 已取證（#1847 分帳 tab 外殼；不掛在 TripLayout 下；#1850 帳本、明細、分帳成員，桌機明細與成員開在右欄；#1851 我的收支、結算；#1827 審查修正：幣別與匯率、舊行程確認旅行幣別） | 11 | expense（空帳本、旅行幣別還沒確認）、expense-blank（還沒有支出）、expense-ledger（有支出：手機清單、桌機表格，含我的收支）、expense-viewer（檢視成員）、expense-detail（`?op=detail`）、expense-delete-failed（沒有刪除成功）、expense-settle（`?op=settle` 分開）、expense-settle-done（已結清）、expense-settle-combined（合併、缺匯率）、expense-currencies（`?op=currencies` 幣別與匯率）、expense-members（`?op=members`）、expense-member-edit（沒有帳號的成員，視窗）、expense-member-viewer（檢視成員，只有 ✕）、pad-expense、pad-expense-detail（iPad 直橫，#1926） |
| `/trip/:tripId/expense/conflicts` | ExpenseConflictsPage | 已取證（#1920 改成疊在分帳頁上的視窗） | 1 | popup-expense-conflicts、popup-stop-conflicts（場景先在 IndexedDB 放好兩筆衝突）；行為由 tests/e2e/expense-conflicts.spec.js 驗（#1846） |
| `/explore` | ExplorePage | 已取證 | 4 | explore、explore-search、explore-region-changed（搜尋後換地區）、pad-explore |
| `/favorites` | PoiFavoritesPage | 已取證 | 30 | favorites（空狀態）、favorites-list、favorites-search（排序、篩選與搜尋）、favorites-pages（超過 200 筆）、favorites-selecting（多選）；選單 popup-favorites-sort-menu（標題列「…」）、popup-favorite-row-menu（列尾「…」） |
| `/favorites/:id/add-to-trip` | AddPoiFavoriteToTripPage | 已取證 | 0 | favorite-add-to-trip（選好行程、載入天數後的表單；`popup-conflict-modal` 另以此頁為背景） |
| `/add-to-trip` | AddPoiFavoriteToTripPage | 已取證 | 4 | add-to-trip（direct mode：帶 place_id／name／lat／lng／address／category 的 query，選行程後載入天數；缺 query 會是「景點資料缺漏」錯誤態，未另取證） |
| `/privacy` | PrivacyPage | 已取證 | 3 | privacy |
| `/login` | LoginPage | 已取證 | 6 | login、login-error、login-rate-limited |
| `/signup` | SignupPage | 已取證 | 3 | signup |
| `/signup/check-email` | EmailVerifyPendingPage | 已取證 | 1 | signup-check-email |
| `/login/forgot` | ForgotPasswordPage | 已取證 | 1 | forgot-password |
| `/auth/password/reset` | ResetPasswordPage | 已取證 | 1 | reset-password |
| `/auth/verify-email` | VerifyEmailPage | 已取證 | 1 | verify-email |
| `/s/:token` | TripSharePage | 已取證 | 14 | trip-share（mock `GET /api/share/:token`；資料取自既有行程 mock，所以起訖時間顯示「—」、副標的國別是 mock 原值） |
| `/developer/apps` | DeveloperAppsPage | 已取證 | 5 | developer-apps |
| `/developer/apps/new` | DeveloperAppNewPage | 已取證 | 3 | developer-apps-new |
| `/developer/apps/:clientId/edit` | DeveloperAppEditPage | 已取證（#1927 編輯與停用，疊在應用列表上的視窗） | 0 | developer-app-edit、developer-app-edit-bottom（最下方的停用）、developer-app-edit-invalid（欄位錯誤）、developer-app-edit-failed（儲存失敗）、developer-app-edit-load-error（載入失敗）、developer-app-edit-suspended（已停用）、popup-developer-app-suspend（停用確認） |
| `/oauth/consent` | ConsentPage | 已取證 | 1 | oauth-consent、oauth-consent-unknown-scope、oauth-consent-error |
| `/oauth/authorize` | OauthAuthorizePage | 已取證 | 0 | oauth-authorize、oauth-authorize-scopes、oauth-authorize-mcp、oauth-authorize-mcp-localhost、oauth-authorize-mcp-step2（MCP OAuth 兩步驟同意頁，#1775）、oauth-authorize-login、oauth-authorize-login-error、oauth-authorize-error（走埠 3001 的建置，憑證種進 IndexedDB） |
| `/invite` | InvitePage | 已取證 | 1 | invite、invite-invalid |
| `/trips` | TripsListPage | 已取證 | 21 | trips-list、trips-list-search、trips-list-empty、trips-list-error、pad-trips-list、pad-timeline、pad-sidebar（iPad 直橫，#1926） |
| `/trips/new` | NewTripPage | 已取證 | 2 | trips-new、trips-new-filled（大概時間、已選目的地）、trips-new-destinations（選目的地）、trips-new-date（日期展開）、trips-new-discard（捨棄確認）、trips-new-saving（送出中）、trips-new-error（送出失敗） |
| `/trip/:tripId` | TripLayout | 已取證 | 41 | trip-detail、trip-detail-long-title（捲動後的長標題）、trip-detail-conflicts（有同步衝突）、trip-sort（調整順序）、trip-stop-expanded、trip-stop-expanded-viewer（檢視成員）、trip-stop-time-edit、trip-stop-note-failed、trip-stop-time-conflict、trip-stop-unsaved-notice、trip-stop-note-replaced、trip-stop-note-replaced-long（名稱很長）、trip-stop-note-replace-ask（取代前詢問）、trip-reload-unsaved（下一頁載入失敗）、trip-reload-unsaved-long（名稱很長） |
| `map` | MapPage | 已取證（場景限制：地圖被擋，畫面是「地圖暫停服務」，不是真實地圖；標記合併的場景用假 Google 地圖） | 19 | trip-map、trip-map-merged（重疊的標記合併）、trip-map-merged-split（點了放大分開）、trip-map-merged-selected（同一點仍選得到）、pad-map |
| `/trip/:tripId/stop/:entryId` | StopDetailRedirect | 已排除（轉址到 `/trips?selected=…&focus=…`，不是畫面） | 9 | — |
| `stop/:entryId/map` | MapPage | 缺口 | 0 | 無場景：與 `map` 同一元件，Google Maps 的 browser key 限制允許網址，localhost 一律 RefererNotAllowedMapError，場景只能拍到「地圖暫停服務」錯誤態，不是單點地圖的真實畫面；只能以真機或允許的網址取證 |
| `print` | TripPrintPage | 已取證 | 1 | trip-print |
| `/trip/:tripId/edit` | EditTripPage | 已取證 | 9 | trip-edit、trip-edit-viewer（檢視成員）、trip-edit-countries（選國家）、trip-edit-publish（公開前確認）、trip-edit-currencies（選旅行幣別） |
| `stop/:entryId/copy` | EntryActionPage | 已取證 | 0 | trip-stop-copy |
| `stop/:entryId/move` | EntryActionPage | 已取證 | 0 | trip-stop-move、trip-stop-move-viewer（檢視成員，移動與複製同一個畫面）、trip-stop-move-custom-time（自訂時間展開）、pad-pane-move |
| `stop/:entryId/change-poi` | ChangePlaceStep（停留點視窗的下一步） | 已取證（選位地圖是假地圖） | 0 | trip-stop-change-poi、trip-stop-change-poi-search、trip-stop-change-poi-favorites、trip-stop-change-poi-custom、trip-stop-change-poi-stale（旅伴先改過）、trip-stop-add-alternate（加入備選） |
| `stop/:entryId/place-info` | PlaceInfoStep（停留點視窗的下一步） | 已取證 | 0 | trip-stop-place-info、trip-stop-place-info-failed、trip-stop-place-info-conflict（旅伴改了同一項）、popup-place-info-discard（捨棄確認） |
| `stop/:entryId/places` | StopPlaces（停留點視窗的下一步） | 已取證 | 0 | trip-stop-places、trip-stop-places-viewer（檢視成員） |
| `/trip/:tripId/stop/:entryId/:action` | EditEntryPage／EntryActionPage | 已排除（上面幾條停留點操作的內容來源，不是另一個畫面） | 0 | — |
| `stop/:entryId/edit` | EditEntryPage | 已取證 | 0 | trip-stop-edit、trip-stop-edit-time（時間展開）、trip-stop-edit-discard（捨棄確認）、trip-stop-edit-conflict（旅伴改了同一欄）、trip-stop-places-failed（地點資料讀取失敗）、pad-pane-edit |
| `/trip/:tripId/add-stop` | AddStopPage | 已取證（選位地圖是假地圖） | 5 | trip-add-stop、trip-add-stop-viewer（檢視成員）、trip-add-stop-search（多選）、trip-add-stop-unsent（換地區後還沒查）、trip-add-stop-favorites、trip-add-stop-with-custom、trip-add-stop-partly-failed、trip-add-stop-custom、trip-add-stop-address、trip-add-stop-incomplete、popup-add-stop-discard（捨棄確認） |
| `/trip/:tripId/add-entry` | LegacyAddStopRedirect | 已排除（轉址到 `add-stop`，不是畫面，#1916） | 0 | — |
| `collab` | CollabPage | 已取證（#1922 主區整頁） | 9 | trip-collab |
| `share` | ShareLinksPage | 已取證（#1922 分享連結，720 以上在右欄） | 2 | trip-share-links（使用中／已過期／已撤銷）、trip-share-links-empty（還沒有連結）、trip-share-new（填表）、trip-share-date（自訂期限的月曆）、trip-share-done（完成，網址只顯示一次）、trip-share-action-failed（撤銷失敗）、popup-share-link-menu（「…」選單） |
| `health` | TripHealthCheckPage | 已取證 | 3 | trip-health（景點正常）、trip-health-report（有報告）、trip-health-no-findings（沒有問題）、pad-trip-health-report、trip-health-issues（列出景點）、trip-health-issues-viewer（檢視成員）、trip-health-error（景點狀態讀取失敗） |
| `history` | TripHistoryPage | 已取證（#1918 異動紀錄） | 1 | trip-history、trip-history-empty（沒有紀錄）、trip-history-loading（載入中）、trip-history-error（載入失敗）、trip-history-forbidden（沒有權限） |
| `notes/:section?` | TripNotesPage | 已取證（#1919 主區整頁） | 5 | trip-notes、trip-notes-viewer、trip-notes-empty、trip-notes-flights、trip-notes-pretrip、trip-notes-emergency、trip-notes-reorder-failed（順序沒有存到） |
| `/trip/:tripId/add-custom-stop` | LegacyAddStopRedirect | 已排除（轉址到 `add-stop?tab=custom`，不是畫面，#1916） | 0 | — |
| `/trip/:tripId/stop/0/change-poi` | LegacyAddStopRedirect | 已排除（轉址到 `add-stop`，不是畫面，#1916） | 0 | — |
| `*` | LegacyRedirect | 已排除（純轉址，不是畫面） | 0 | — |

## 彈出層（Sheet／Modal／Dialog／Popover／Toast／Banner）

| 元件 | 說明 | 狀態 | mock 場景 |
|---|---|---|---|
| AccountSheet | 帳號頁以 sheet 開在背景頁之上 | 已取證 | `popup-account-sheet` |
| TripPickerPopover | 探索頁選行程 | 缺口 | 無：元件沒有任何掛載點（`src/` 內只有它自己的檔案與測試引用；`ExplorePage` 只剩註解、`TripsListPage` 剩一組無人使用的 `tripPickerOpen` state），使用者走不到，造不出真實狀態 |
| ConfirmModal | 確認對話框 | 已取證 | `popup-confirm-modal`（「登出其他所有裝置」）、`popup-bot-revoke-confirm`（我的 Bot 撤銷） |
| ConflictModal | 衝突對話框 | 已取證 | `popup-conflict-modal` |
| InputModal | 輸入對話框 | 已取證 | `popup-input-modal`（探索頁「自訂地區」） |
| CollabSheet | 共編設定 | 缺口 | 無：唯一掛載點是 `TripPage` 內的 `<InfoSheet open={activeSheet === 'collab'}>`，而 `activeSheet` 只會被 `TripPageHandle.openSheet()` 設定，全 `src/` 沒有任何呼叫端；`?sheet=collab` 會直接轉址到 `/trip/:id/collab` 頁。使用者走不到 |
| InfoSheet | 資訊 | 缺口 | 無：同上，唯一掛載點與 CollabSheet 相同，沒有入口；造不出真實狀態 |
| TravelPillDialog | 交通方式（手機底部視窗、iPad 與桌機置中） | 已取證 | `popup-travel-pill-dialog`、`popup-travel-manual`、`popup-travel-other`、`popup-travel-discard`、`popup-travel-error` |
| FavoritesFilterSheet | 收藏的篩選視窗（只有手機） | 已取證 | `popup-favorites-filter` |
| NoteSheet | 筆記項目的新增與編輯視窗 | 已取證 | `popup-note-flight`、`popup-note-flight-new`、`popup-note-date`、`popup-note-time`、`popup-note-discard`、`popup-note-delete`、`popup-note-error`、`popup-note-lodging`、`popup-note-reservation`、`popup-note-pretrip`、`popup-note-emergency` |
| TripSheet / TripSheetTabs | 行程 sheet | 已取證（僅桌機寬） | `popup-trip-sheet`（地圖分頁，聊天分頁已退場；手機寬該欄 display:none，所以只取桌機寬。地圖分頁受 Google Maps 被擋的限制，見 review 發現 4） |
| TripCardMenu | 行程卡「⋯」選單與長按、右鍵的精簡版（`TripsListPage`） | 已取證 | `popup-trip-card-menu`、`popup-trip-card-hold`（長按） |
| TripActionsMenu | 行程頁標題列「⋯」選單（`TripStackLayout`、`TripsListPage` 的詳情） | 已取證 | `popup-trip-actions-menu`、`popup-trip-actions-menu-viewer`（檢視成員） |
| RailRowMenu | 時間軸停留點列的「⋯」選單與長按、右鍵的精簡版（popover API） | 已取證 | `popup-rail-row-menu`、`popup-rail-row-hold`（長按）、`popup-stop-place-menu`（管理地點的備選） |
| TripSelect | 下拉面板（Headless UI Listbox） | 已取證 | `popup-trip-select`（加入行程頁的行程下拉） |
| TripTimePicker | 時間面板（時／分兩欄） | 已取證 | `popup-trip-time-picker`（加入行程表單的開始時間） |
| ErrorBanner | 錯誤橫幅 | 已取證 | `popup-error-banner`（另有 `login-error`、`trips-list-error` 也渲染同一元件） |
| ServerStatusBanner | 伺服器狀態橫幅 | 已取證 | `popup-server-status-banner` |
| ExpenseSheet | 記支出／編輯支出的表單視窗（手機底部視窗、iPad 與桌機置中） | 已取證 | `popup-expense-sheet`、`popup-expense-sheet-exact`、`popup-expense-sheet-percent`、`popup-expense-sheet-shares`、`popup-expense-category`（分類選單）、`popup-expense-discard`（捨棄確認）、`popup-expense-edit`、`popup-expense-delete`（刪除確認） |
| RepaymentSheet | 記還款／修正還款的表單視窗（手機底部視窗、iPad 與桌機置中） | 已取證 | `popup-repayment-sheet`（從建議轉帳帶入）、`popup-repayment-fix`（修正） |
| ExpenseMenu | 分帳頁標題列「⋯」與帳本列的情境選單 | 已取證 | `popup-expense-menu`（標題列「⋯」；帳本列的右鍵／長按選單是同一元件，由 tests/e2e/expense-members-expenses.spec.js 驗） |
| Toast | 提示訊息 | 已取證 | `popup-toast-error`、`popup-pdf-without-notes`（帶「重試」）、`popup-toast-online`（error 與 online 兩種；離線 Toast 在全域橫幅在場時不再出現，#1587 14；success、info 未造） |

## 已知缺口
- `/account/password`、`/oauth/consent`、`/oauth/authorize`、`/auth/callback` 已由 #1565 補場景（見路由表）。
- #1566 補：錨定選單與下拉面板六個元件已造場景（見彈出層表）；`popup-trip-select` 與時間、日期面板各只取一個呼叫端，其他呼叫端（筆記區塊的日期時間、編輯行程的語言下拉等）同一元件，未逐一取證。`TripCardMenu`／`TripActionsMenu` 的「取消歸檔」沒有場景（單元測試涵蓋）。地圖類場景（`map`、`trip-map` 與 `popup-trip-sheet` 的地圖分頁）受 Google Maps 被擋限制，畫面是「地圖暫停服務」，不是真實地圖。
- 彈出層清單由元件檔名比對得出，沒有對應的比對測試；錨定選單（`TripCardMenu`、`TripActionsMenu`、`RailRowMenu`）與下拉面板（`TripTimePicker`、`TripSelect`）後來已補進上表，目前共 20 列（#1793 刪除兩個 AI 同意元件後）。
- 路由未取證 1 條（見上表「缺口」列）：`stop/:entryId/map`（Google Maps 被擋，只拍得到錯誤態）。已處理：#1566 補 `/add-to-trip`（`/favorites/:id/add-to-trip` 另有獨立場景）；#1567 補 `/s/:token`、`stop/:entryId/{copy,move,change-poi,edit}`、`add-custom-stop`。
- 彈出層缺口 3 個：`TripPickerPopover`、`CollabSheet`、`InfoSheet`，都是沒有入口的元件（死碼，已另開 PR #1584 移除；本 PR 不動產品）。
