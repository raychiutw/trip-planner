# ADR-0018：清掉 AI 聊天殘留、tp skill 只留每日健檢、寄信改由 api 直接呼叫 Apps Script

- **Status**：Accepted（2026-12-20 `/grill-with-docs`）。修訂 [ADR-0015](0015-retire-builtin-ai-bots-write-directly.md) 的「資料」一項，修訂 [ADR-0011](0011-split-web-api-agent-and-bearer-token.md) 中 agent 的寄信職責。
- **來源**：AI 聊天殘留與 agent 去留 grill（Q1–Q16）。

## Context

ADR-0015 讓 Tripline 不再自己跑 AI，但留下殘留：`trip_requests` 與子表成為不再寫入的空表，api 仍有幾處引用它們與 `tripline-tp-request` scope；agent repo 裡還有十二個 tp-* skill，多數是為已退場的 AI 管線或維運者手動改資料而寫，現在由使用者的 Bot 透過公開 MCP 取代。

同時，寄信是 api 唯一需要「從外面連進 Mac mini」的理由：api 經 Tailscale Funnel → Caddy → agent 的 `/internal/mail/send` 用 Gmail SMTP 寄出。這條連入路徑是歷來最常出事的環節，斷線時邀請、驗證、重設密碼的信都寄不出去。

起初考慮把 agent 整個刪掉，但每日健檢（產報告、自動修復開 PR、發 Telegram）要在擁有者的機器上用 `claude` 跑，搬到別處都有代價，因此保留 agent。

## Decision

- **AI 聊天殘留徹底移除**：`trip_requests` 與子表、api 裡的引用、`tripline-tp-request` scope 與相關文件都清掉。Bot 分頁、公開 MCP、登入授權、存取權杖**保留**，它們是現在唯一的 AI 入口。
- **舊資料直接 DROP**：DROP 前先匯出一份 SQL 存在擁有者本機（不進 git）。順序照 DROP 慣例：先上線不再讀取這些表的程式碼，確認沒有讀取者後才套 DROP。這推翻 ADR-0015「保留空表、migration 只加不刪」的做法：留著的空表只會誤導之後讀 schema 的人與 agent。
- **DROP 實際範圍（2026-12-21 `/grill-with-docs` 補充，#1866）**：開工前查正式 D1 發現前提不符——`trip_requests` 不是空表（288 筆，ADR-0015 說的清空 migration 沒有落實）、`requests` 正式與 staging 都不存在、`trip_note_ai_jobs` 以 ON DELETE CASCADE 掛在 `trip_requests` 下、`trip_health_reports` 仍在用卻有外鍵指向它。定案：
  - DROP `trip_requests`、`companion_request_actions`、`trip_note_ai_jobs`、`trip_note_ai_exclusions`（後兩張屬已退場的 AI 筆記生成；筆記內容本身在行前須知等表，不受影響）；`requests` 用 `IF EXISTS`。
  - `trip_health_reports` 重建拿掉 `request_id`（有外鍵，SQLite 不能直接 DROP COLUMN）；健檢回應不再有 `requestId`。
  - `audit_log.request_id`（全空、無索引無外鍵）以 `DROP COLUMN` 拿掉；稽核查詢移除 `request_id` 參數，**帶這個參數回 400**（不默默忽略，免得呼叫端以為篩選生效）。`audit_log` 內表名為 `trip_requests` 的舊紀錄保留。
  - App 的稽核與健檢 model 一併拿掉 `requestId`。
  - 匯出排除已刪帳號與已刪行程的資料（匯出檔會是那些資料唯一的副本），存擁有者本機、權限 600、不進 git。
  - migration gate 不改邏輯：以 `--write-baseline` 把這支 DROP migration 納入人工審查過的基準線，PR 明寫是人工放行。
- **tp skill 只留 `tp-daily-check`**：其餘十一個（資料操作與開發用的 tp-code-verify、tp-claude-design、tp-ux-verify）全部移除。`tp-daily-check` 的自動修復範圍擴大到 app、web、api、agent 四個專案：問題在哪個專案就在那裡修、跑 `/code-review`、開 PR；不再呼叫 `/tp-code-verify`。
- **每日健檢照舊**：仍由 Mac mini 的 agent 每天 06:10 跑，自動修復與全部檢查項目不變。
- **agent 保留**：api-server 繼續跑排程（每日健檢、auth-cleanup、Google 地點資料重新整理、log 輪替），手動腳本與 D1 備份腳本也保留。差別只在它**不再接受外部連線**。
- **寄信改由 api 直接呼叫 Google Apps Script**：Worker 以 `fetch` POST 到 Apps Script Web App，由同一個 Gmail 帳號寄出。驗證用放在請求內容裡的共用密鑰（Apps Script 的 `doPost` 讀不到 header），密鑰存在 api 的 secret。寄信入口 `/internal/mail/send`、Tailscale Funnel、Caddy 的 `/tripline/api` 路由、funnel-guard，以及 api 的 `TRIPLINE_API_URL`、`TRIPLINE_API_SECRET`、`AGENT_SIGNING_KEY_*` 隨之移除（Caddy 的其他路由不受影響）。
- **D1 還原**：以 Cloudflare D1 Time Travel 為主要還原手段，本機備份腳本照留。

## Considered Options

- **刪掉 agent，每日健檢搬到 GitHub Actions 或 Claude 雲端排程**：可以拿掉整台 Mac mini 的依賴，但自動修復得把 Claude 憑證放到雲端（曾發生組織停用訂閱憑證、健檢停擺），擁有者選擇留在本機。
- **agent 瘦身成只跑每日健檢，排程清理搬進 api cron**：擁有者選擇維持現有排程不搬，降低這次變動的範圍。
- **寄信維持 Gmail SMTP 經 agent**：不必改程式，但保留整條連入路徑與它的故障模式。
- **寄信改用 Cloudflare Email Sending**：不經 Google，但需要自己的網域與 DNS 設定，目前沒有。
- **`trip_requests` 保留空表**（ADR-0015 原做法）：零風險，但殘留結構會一直被誤讀。

## Consequences

- 寄信改由 Apps Script 承擔，受個人 Gmail 經 Apps Script 的每日收件人配額限制（約 100 位）；用量變大時要改方案。Apps Script Web App 回應會先 302 轉址，Worker 端要能處理。
- staging 目前不寄信；是否讓 staging 也接 Apps Script（另一組密鑰）在實作時決定，預設維持不寄。
- Mac mini 不再有任何對外開放的 Tripline 服務；agent 掛掉只影響排程與每日健檢，不影響使用者操作。
- DROP 後 `trip_requests` 的歷史對話只存在那份本機匯出檔，這是單向門。
- 擁有者手動改行程資料不再有 tp skill，改用自己的 Bot 透過公開 MCP。
