# 第三方服務額度清單

Tripline 用到的第三方服務、免費額度、超量後會怎樣、對策與監控方式。目標是每月活躍幾百人的規模下第三方費用為 0 元。

- 額度與價格依 2026-12-13 查證的官方頁面，來源附在各節；Google 頁面沒有日期標示。
- 規格：#1803。服務範圍涵蓋 web（本 repo）、trip-planner-api、trip-planner.flutter、trip-planner-agent。
- 規模變大時先看「Google Maps Platform」與「Cloudflare」兩節：只有 Google Maps 超量會直接扣款。

## 費用防護總覽

| 防護 | 內容 |
|---|---|
| 每月總額度（自動停用） | API 在呼叫 Google 前先累計本月用量，每個計費方法用到每月免費次數就停用到下個月，回 503 `MAPS_QUOTA_EXHAUSTED`「本月查詢額度已用完」並附恢復日期（trip-planner-api#142）。網頁載入地圖前先向 API 登記（#1810）。 |
| 手動停用開關 | `MAPS_LOCKED`，由 `POST /api/admin/maps-lock` 手動開關，擋伺服器端的所有 Google 查詢。緊急時用（例如 key 外洩）。 |
| Google Cloud 每日配額 | **不設**。各 API 維持 Google 預設的每日上限。 |
| 預算警示 | Google Cloud 專案 `trip-planner-490413`，`trip-planner 每月 TWD 160 警示`（約 USD 5，帳單幣別是 TWD），實際支出 50%／90%／100% 寄信給帳單管理員。只通知、不停用服務。 |
| 每日用量監控 | trip-planner-agent 每日檢查各 Google 方法的本月用量，80% WARN、90% CRITICAL 發 Telegram。 |

已知取捨：Google 端沒有每日硬上限，若每月計數程式出錯，費用只剩預算警示會通知。決策紀錄見 [ADR-0005](adr/0005-google-maps-platform-only.md)。

## Google Maps Platform

計費月份與 Google 每日配額都以太平洋時間計算（台灣時間下午 3 點或 4 點換日）。超過免費次數後直接從綁定的帳單扣款，不會自動停止。

| 計費方法（SKU） | 用在哪裡 | 計費等級 | 每月免費 | 超過後（每千次） | 每月上限（API 計數） |
|---|---|---|---|---|---|
| Places Text Search（`SearchText`） | 搜尋地點 `/api/poi-search` | Pro（拿掉評分後，#1803） | 5,000 | US$32 | 5,000（降為 Pro 前是 Enterprise 1,000） |
| Place Details（`GetPlace`） | 選建議後取座標與營業時間、「重新檢查」、每日自動更新地點 | Enterprise（欄位含評分、營業時間、電話、價位） | 1,000 | US$20 | 1,000 |
| Place Details 只查名稱 | 網頁點地圖上的 Google 地點 | Pro | 5,000 | US$17 | 與 `GetPlace` 共用 1,000 |
| Autocomplete（`AutocompletePlaces`） | 自訂地點輸入建議 | Essentials | 10,000 | US$2.83 | 10,000 |
| Routes `computeRoutes` | 地圖路線、交通時間重算、修改交通段 | Essentials（沒用路況、中途點 ≤ 10） | 10,000 | US$5 | 10,000 |
| Maps JavaScript API（Dynamic Maps） | 網頁的行程地圖、地圖頁、選位置地圖 | Essentials | 10,000 次地圖載入 | US$7 | 10,000（#1810） |
| Maps SDK for iOS／Android | App 的地圖（`google_navigation_flutter`，沒用 map ID、沒設導航目的地） | — | 不限量 | 免費 | 不計數 |

- Places 依欄位組合中最高等級的欄位計費；欄位含評分、營業時間、電話或價位就算 Enterprise。
- 帶 session token 的建議查詢，若以 Pro 以上欄位的地點詳情結束，整段建議免費；沒帶 token 或放棄的 session，每次建議都計費。web 與 App 選建議後都要帶同一個 session token。
- Routes 用到路況、11 個以上中途點或最佳化順序會升為 Pro（5,000 免費）。
- App 若改用 map ID 或呼叫導航目的地，會改計 Dynamic Maps 或 Navigation Request（每月 1,000 次免費、每千次 US$25），要先加入計數。

**超量後**：Google 照常回應並扣款。API 的每月計數用完時不再呼叫 Google，搜尋、建議、路線、地點詳情回 503，網頁地圖不載入；行程其他功能（時間軸、筆記、已存的地點與交通時間）照常。若 Google 自己回 429／RESOURCE_EXHAUSTED，API 回 503 `MAPS_QUOTA_EXHAUSTED`。

**對策**（#1803）：搜尋要登入並有每人每日上限；`/api/route` 依 IP 計次並快取 24 小時；交通段修改、「重新檢查」、交通時間重算有每人頻率限制；每日自動更新地點最多 10 次；Lighthouse CI 不打正式站。

**監控**：trip-planner-agent 每日從 Cloud Monitoring 讀本月各方法用量並與上表比較；API 的每月計數；Google Cloud 預算警示信。

來源：
- 價格與免費額度：https://developers.google.com/maps/billing-and-pricing/pricing
- 各等級每月免費次數：https://developers.google.com/maps/documentation/routes/usage-and-billing
- Places 欄位與計費等級：https://developers.google.com/maps/documentation/places/web-service/usage-and-billing 、https://developers.google.com/maps/documentation/places/web-service/data-fields
- Autocomplete session：https://developers.google.com/maps/documentation/places/web-service/session-pricing
- Routes 計費等級：https://developers.google.com/maps/billing-and-pricing/sku-details/routes
- 地圖載入與 Maps SDK：https://developers.google.com/maps/billing-and-pricing/sku-details/maps
- Navigation SDK：https://developers.google.com/maps/documentation/navigation/android-sdk/usage-and-billing
- 配額與費用控管：https://developers.google.com/maps/billing-and-pricing/manage-costs
- 配額錯誤碼：https://docs.cloud.google.com/docs/quotas/troubleshoot
- 預算只通知不停用：https://docs.cloud.google.com/billing/docs/how-to/budgets ；支出上限不支援 Maps：https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps

## 其他執行期服務

| 服務 | 用在哪裡 | 免費額度 | 超量後 | 對策 | 監控 |
|---|---|---|---|---|---|
| Cloudflare Workers（trip-planner-api） | 整個後端、`*/10` 排程 | 每日 100,000 次請求；每次 CPU 10 ms；每次 50 個子請求；帳號 5 個排程 | 回 Error 1027 到 UTC 0 點；子請求超過 50 該次請求失敗 | 交通時間整趟重算約 52 個子請求，已貼近 50 的上限，行程變大時先處理這裡；付費方案 US$5／月起 | Cloudflare 主控台；agent 每日報告讀 GraphQL Analytics |
| Cloudflare Pages（web） | SPA 與 `functions/s`、`functions/trip` | 每月 500 次建置；Functions 計入 Workers 請求額度 | 建置排隊或失敗；Functions 同 Workers | — | Cloudflare 主控台 |
| Cloudflare D1 | 所有資料、頻率限制、Places 快取、`api_logs`、停用開關、每月計數 | 每日讀 500 萬列、寫 10 萬列；5 GB，每個資料庫 500 MB | 查詢被擋到 UTC 0 點；容量滿時無法寫入 | 頻率限制與快取每小時清理 | Cloudflare 主控台；agent 每日報告 |
| Cloudflare Web Analytics | 網頁流量統計（Pages 注入） | 免費 | — | — | — |
| Gmail SMTP（Mac mini，經 Tailscale Funnel） | 驗證信、重設密碼、改密碼通知、邀請信 | 每日 500 封 | 「已達寄件上限」，停 1–24 小時 | 驗證／重設信依 IP 與 email 每小時 3 次；邀請信有每人頻率限制（#1803） | 寄信失敗記錄並發 Telegram |
| Tailscale Funnel | API 寄信經過的通道 | 個人方案（未另查額度） | Mac mini 或 Funnel 中斷時所有信件寄不出 | agent 的 funnel-guard 看門狗 | 寄信失敗的 Telegram 警示 |
| Resend | 已不使用，API 只剩旗標判斷 | — | — | — | — |
| Telegram Bot API | ops 警示 | 同一對話約每秒 1 則 | 回 429，訊息遺失 | API 的 5xx 警示加節流（#1803）；agent 端已有節流 | — |
| Sentry（Developer 方案） | 網頁錯誤、10% 效能追蹤、CSP 回報 | 每月 5,000 個錯誤、5M spans | 超量的事件直接丟棄，不收費 | Replay 關閉、追蹤取樣 10%、過濾雜訊 | Sentry 額度信；agent 每日報告 |
| Google Cloud Monitoring API | 讀 Google Maps 本月用量（`/api/admin/quota-estimate`） | 讀取 API 未另查額度，每日呼叫一次 | 監控資料取不到 | — | — |
| Google PageSpeed Insights API | agent 每日報告（排程目前關閉） | 未另查額度 | 該段報告失敗 | — | — |
| Google Fonts | 網頁字型 | 免費 | — | 載入失敗用瀏覽器字型 | — |

來源：
- Workers 限制：https://developers.cloudflare.com/workers/platform/limits/ （頁面標示 2026-11-25 更新）；價格：https://developers.cloudflare.com/workers/platform/pricing/ （2026-12-08）
- D1：https://developers.cloudflare.com/d1/platform/pricing/ （2026-10-30）、https://developers.cloudflare.com/d1/platform/limits/ （2026-11-30）
- Pages：https://developers.cloudflare.com/pages/platform/limits/ （2026-11-28）
- Gmail 寄件上限：https://support.google.com/mail/answer/22839
- Sentry：https://sentry.io/pricing/ 、https://docs.sentry.io/pricing/quotas/ （2026-12-04）
- Telegram：https://core.telegram.org/bots/faq

## 開發與發佈服務

| 服務 | 用在哪裡 | 免費額度／費用 | 超量後 | 對策 | 監控 |
|---|---|---|---|---|---|
| GitHub Actions | 四個 repo 的 CI、商店發佈 | 公開 repo（api、web、flutter）的標準 runner 免費；私有 repo（agent）每月 US$12 用量（Linux 每分鐘 US$0.006，約 2,000 分鐘；macOS US$0.062） | 私有 repo 沒綁付款方式時，用完就停止執行 | agent 的 workflow 由 `vars.AGENT_WORKFLOWS_ENABLED` 控制；macOS runner 只在 App 發佈時用 | GitHub 帳單頁 |
| Lighthouse CI 暫存報告 | 本 repo `lighthouse.yml` | 免費 | — | 改測 Cloudflare Pages 預覽部署，不打正式站（#1807） | — |
| Firebase Test Lab | 已停用（2026-11-02），workflow、測試與 Google Cloud 資源依 #1803 移除 | Blaze 每日 60 分鐘虛擬裝置、30 分鐘實體裝置 | 每裝置小時 US$1／US$5 | 移除 | — |
| Apple Developer Program | App Store、TestFlight | **每年 US$99**，需續約 | 未續約時 App 從 App Store 下架、無法上傳新版 | 續約日前一個月確認付款 | 續約日：**待填**（在 developer.apple.com 的 Membership 頁查看） |
| Google Play Console | Android 發佈 | 一次性 US$25 | — | — | — |
| Claude Code（`claude -p`） | agent 每日自動檢查與修正 | 業主的 Claude 訂閱 | 達用量上限時當日排程失敗 | 同時只跑一個 | 啟動失敗發 Telegram |

來源：
- GitHub 方案：https://docs.github.com/en/get-started/learning-about-github/githubs-plans ；Actions 計費：https://docs.github.com/en/billing/concepts/product-billing/github-actions ；runner 價格：https://docs.github.com/en/billing/reference/actions-runner-pricing
- Firebase Test Lab：https://firebase.google.com/docs/test-lab/usage-quotas-pricing
- Apple Developer Program：https://developer.apple.com/support/purchase-activation/
- Google Play Console：https://support.google.com/googleplay/android-developer/answer/6112435
