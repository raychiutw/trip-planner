# ADR-0015：內建 AI 退場，改由第三方工具（Bot）透過公開 MCP 直接讀寫

- **Status**：Accepted（2026-12-11 `/grill-with-docs`）。取代 [ADR-0012](0012-ai-data-consent-requester-and-owner.md) 與 [ADR-0007](0007-request-termination-cancel-and-reap.md)。
- **來源**：AI 聊天退場 grill（Q1–Q21）；建立在 [ADR-0014](0014-third-party-access-token-and-mcp-oauth.md) 的第三方存取之上。

## Context

Tripline 自己跑 AI：聊天、AI 健檢、AI 筆記生成都是建立 `trip_requests`，由 agent 的 request worker 以受限 token 執行 `claude -p /tp-request`，再寫回結果。這條管線要維護 agent 常駐服務、mint-restricted、兩道 AI 閘門（操作授權、資料同意）、終結與收屍機制，而且 AI 用量算在 Tripline 頭上。ADR-0014 上線後，使用者已經能讓自己的 Bot（MuseBot、Claude 等）以自己的身分透過公開 MCP 存取行程，公開 MCP 也已涵蓋 agent MCP 除了回覆請求以外的全部行程操作。App 尚未上架，沒有既有使用者要照顧。

## Decision

- **Tripline 不再自己跑 AI**：聊天、AI 健檢、AI 筆記生成全部退場，不保留任何背後處理的 agent。
- **Bot 直接寫入，沒有佇列**：Bot 透過公開 MCP 讀行程、自己分析、直接寫回，寫入立即生效。沒有「處理中」狀態，也沒有逾時與收屍。
  - 健檢：新增 `saveHealthReport` 工具，寫入需要 `trips:write`、行程在 Bot 的行程範圍內，成員角色 viewer 不能寫（會覆蓋最新報告，算寫入）。
  - 筆記：補上航班、住宿、預訂、行前須知、緊急聯絡的新增、修改（`trips:write`）與刪除（`trips:delete`）工具，沿用「不得覆蓋人工維護的項目」與去重。
  - 健檢與筆記各提供一個 MCP prompt，內容是準則文字；Tripline 不因此執行任何東西。
  - 報告與筆記標示由哪個 Bot（存取權杖或已連結的應用的名稱）在何時產生。
- **移除請求流程**：請求相關端點（建立、讀取、即時推送、回覆、健檢觸發、筆記生成）與公開 MCP 的 `createRequest`、`runHealthCheck`、`generateNotes`、`listRequests` 直接移除，不留相容端點（未上架）。
- **兩道 AI 閘門整套退場**：AI 操作授權（含 `tripline-tp-request` client 與既有授權）與 AI 資料同意都移除。第三方工具依 ADR-0014 以使用者身分、在存取範圍內操作，資料交給哪個 AI 是使用者自己選的工具，不由 Tripline 另行取得同意。
- **agent 收掉 request 管線**：request worker、`/trigger`、`/tp-request`、contained 執行環境、agent MCP，以及 api 的 `mint-restricted`。寄信、每日檢查與清理排程保留。
- **資料**：`trip_requests` 與子表保留但不再寫入（migration 只加不刪），既有資料以 migration 清空；已產生的健檢報告與筆記保留。
  - **修訂（2026-12-21）**：清空既有資料的 migration 當時沒有落實（正式仍有 288 筆）；保留空表的做法由 [ADR-0018](0018-drop-ai-request-residue-mail-via-apps-script.md) 改為匯出後 DROP，範圍見 ADR-0018 與 #1866。
- **介面**：root tab 改為行程、地圖、收藏、Bot；預設停在行程，Bot 放最後、桌機側欄放最下面，不佔顯眼位置。Bot 頁沿用接入說明，主要動作是建立存取權杖與用 Claude 連接。健檢、筆記頁的 AI 按鈕改為「請你的 Bot 處理」：顯示一句可複製的指令，加上連到 Bot 頁的入口。
- **開工時機**：第三方存取的三個 PR 合併後，從 master／main 開始。

## Considered Options

- **保留內建 AI 與管線**：體驗最完整，但成本與維運都在 Tripline，與「行程資料平台」的方向不符。
- **只退場聊天，保留健檢與筆記**：只要留下任何一項，agent、mint、兩道閘門就都得繼續維護，省不到成本。
- **Bot 透過 `createRequest` 等工具排進 Tripline 自家 AI**：仍要 agent 管線，而且結果晚到、要處理逾時。
- **只開讀取，讓 Bot 在對話裡講結果**：最省事，但 App 的健檢頁與筆記頁沒有東西可顯示。
- **保留相容端點回 410**：App 未上架，沒有舊版 client 要照顧。

## Consequences

- 沒接 Bot 的使用者就沒有 AI 功能；Bot 頁與「請你的 Bot 處理」是唯一入口。
- 健檢與筆記的品質取決於使用者的 Bot 與它是否照 MCP prompt 的準則做，Tripline 只保證寫入時的權限與資料保護。
- 公開 MCP 的寫入面變大（健檢報告、筆記 CRUD），工具輸出仍照 ADR-0014 遮罩其他成員的聯絡資料。
- `trip_requests` 等表成為不再寫入的殘留結構；日後若要刪表，得另外處理 migration 只加不刪的規定。
- `listShares` 的 `visibleSections` 改為直接回傳陣列，web 一併調整，Bot 不必自行解析。
