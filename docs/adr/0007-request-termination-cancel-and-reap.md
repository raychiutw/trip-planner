# ADR-0007：AI 聊天請求的終結 —— 取消＝停止等待，終結原因獨立成欄

- **Status**：Superseded by [ADR-0015](0015-retire-builtin-ai-bots-write-directly.md)（2026-12-11：請求流程退場，Bot 直接寫入，不再有終結與收屍）。原狀態：Accepted
- **來源**：2026-07-28 `/grill-with-docs`（「AI 聊天卡在處理中」）

## Context

`trip_requests` 停在 `processing` 就永遠停在那裡。api-server 的 reaper 到 90 分鐘 orphan cap 只 `tmux kill-session`，完全不動 request row；除了 notes AI job 的 10 分鐘超時與 mint-restricted 的 no-consent park，沒有任何機制會替一般聊天請求收屍。

後果不只是「多一個轉圈圖示」：`ChatPage` 的 `composerDisabled` 綁 inflight 請求，所以一筆殭屍請求會讓**整個聊天不能用**；而 api-server 的 `peekPendingRequest` 依 `processing → open, oldest-first` 撈，一筆殭屍還會 head-of-line block 所有行程的隊列。

使用者的訴求其實是兩件事：**「已經沒人在處理了」**（系統該收屍）與**「我不想等了」**（使用者該有出口）。

## Decision

**取消的語意是「停止等待」，不是「中止 AI」。** 按下去只把 request 標成終結、放開輸入框、解開隊列。不追殺 mac mini 上的 claude session —— 那需要一整條新的控制通道，而 claude REPL 沒有安全中斷點，強行中止只會留下更難解釋的半套改動。

**終結原因存成獨立欄位 `terminal_reason`（`cancelled` / `timed_out` / `error` / `needs_consent`），`status` 維持既有四值。**

**兩層收屍，時鐘必須錯開**：

1. api-server 在**確定不會再有人處理**時就地標 `timed_out` —— reaper 收尾、tmux 起不來、REPL 未就緒、skill 未提交。`containmentReady()` 為 false **不標**（暫時性失敗，下輪 cron 會再試）。
2. 100 分鐘牆鐘兜底，lazy 掛在 `GET /requests/:id`（`useRequestSSE` 的 30 秒 always-on polling 打的就是它），涵蓋 api-server 自己掛掉／mac mini 離線。**不掛 SSE**：那條 stream 30 分鐘就關，活不到 100 分鐘。

**終結後 worker 遲到的 PATCH，`status` 段當 no-op 不丟 400，`reply` 照寫。**

## Considered Options

**把 `cancelled` / `timed_out` 加進 `status`（否決）。** 語意最正，但 SQLite 改 CHECK constraint 只能整張表 swap，而 `trip_requests` 現在有 4 張 children FK（`poi_favorites` companion 映射、`trip_health_reports`、trip_notes linkage、`trip_note_ai_jobs`，其中 3 條 `ON DELETE CASCADE`）。`migrations/0047` 開頭記著這條路造成過 **prod 資料全失** —— D1 每個 statement 獨立 connection，`PRAGMA foreign_keys = OFF` 不持久，`DROP TABLE` 直接 CASCADE 砍光 children。要走就得寫 0047 那套 backup-restore 全套。純 `ALTER TABLE ADD COLUMN` 繞開整個地雷，`GROUP BY terminal_reason` 一樣聚合得到。

**牆鐘設 15 分鐘對齊「AI 健檢 5–15 分鐘」的文案（否決）。** 牆鐘**必須大於** `ORPHAN_MAX_AGE_MS`（90 分鐘），所以取 100 分鐘。短於它，健康 session 還在工作時 request 就被標終結 → session 的 `tripHasPending` 看不到待處理 → 自己 kill → 完全重演 #237（30 分鐘 orphan timeout 誤殺大 request，反覆重做永遠做不完）。使用者體驗不靠這層扛，靠一送出就在的「停止等待」鍵。

**完全靠 `reply` 文字區分終結原因（否決）。** 零 migration，但日後要統計「幾筆是超時死的」只能比對文字或翻 `audit_log`，而 `audit_log` 目前無保留期政策且 rollback 功能在讀它，不適合當長期報表來源。

## Consequences

- **取消不等於行程不會再被改。** entries／days 走 Option E owner 身份 token 經 `hasWritePermission`，不受 companion gate 約束（那個 gate 只掛 `poi-favorites` 三條路徑）。唯一邊界是 `mint-restricted` 只肯為 `open`/`processing` 的 request 簽章，所以既有 token 用到過期（≤1 小時）就再也續不到。UI 文案必須誠實反映這件事，不能講成「已中止」。
- 取消時前端**不寫 `reply`**，那格留給遲到回報。泡泡文案由 `terminal_reason` 驅動。
- 「停止等待」鍵一送出就在，不依賴任何時鐘 —— 也因此 `useRequestSSE` 的 `elapsedMs` 每次 mount 重新計時（重整後顯示錯誤的等候分鐘數）是**獨立**的既有問題，不阻擋這個決策。
- `terminal_reason` 是 additive 欄位 → 上線順序遵 additive 規則：**先套 migration 再 merge**（見 `ARCHITECTURE.md` 的 D1 migration 章節）。
- 一個終結語意拆在兩個欄位，讀取端要記得同時看 `status` 與 `terminal_reason`。這是為了避開 0047 地雷付的代價。
- **終結與收尾共用**（#1283、#1284）：PATCH、牆鐘、未授權拒發及筆記期限都經 `_requestTermination`。request 先終結，健檢及筆記依 linkage 獨立收尾；關聯查詢或寫入失敗不復活 request。重送 PATCH、讀取已終結 request 或再次拒發 mint 均可補做。首次終結的狀態與原因保留，遲到 reply 仍依原本內容及 generation 規則處理。

## 自動終結適用矩陣（2026-09-21）

| 觸發 | 一般聊天 | 健檢 | 筆記 |
| --- | --- | --- | --- |
| GET request，100 分鐘無活動 | request failed / timed_out | 同左，報告 failed | 同左；job 已超過自身期限則 timed_out，否則 failed |
| mint-restricted，owner 無 Consent | failed / needs_consent，保留授權指引 | 同左，報告 failed，保留健檢授權說明 | 同左，job failed / NOTES_AI_APPLY_FAILED，保留筆記授權說明 |
| 筆記 10 分鐘期限 | 不適用，聊天沒有筆記 job | 不適用，健檢沒有筆記 job | request failed / timed_out；job timed_out / NOTES_AI_JOB_STALE |

筆記期限由 job 的 `timeout_at` 判斷，在讀取 AI state、建立下一代、及處理尚未終結 request 的非 failed 更新時檢查。收尾只更新該 request 的 job，不以舊 generation 覆寫新筆記。

100 分鐘判斷留在 SQLite，寫入時再比對觀察到的活動時間；worker 若已恢復活動，就不套用這次逾時。mint 的自動終結只更新仍在等待的 request；檢查 Consent 期間若已有終結回報，保留該回報。各入口仍先執行原本權限檢查，mint 重試始終拒發 terminal request 的 token。worker 90 分鐘上限不在此流程修改。

## 更新（2026-10-27）：contained 路徑改為 `claude -p`

contained `/tp-request` 不再是常駐 tmux REPL + watcher：每輪是一個 `claude -p` process，結束即處理完（最多 `PRINT_MAX_ROUNDS`=3 輪 × 單輪 30 分鐘逾時，約 91 分鐘）。上文「session 的 `tripHasPending()` 自己 kill-session」的機制只剩 plain tmux session（`/tp-daily-check`）還適用；`ORPHAN_MAX_AGE_MS`（90 分鐘）仍是 `cleanupOrphans` 的上限，所以「牆鐘必須大於它」的不變量不變（由 `request-worker.test.ts` 鎖住），contained 路徑最壞情況（3 輪都跑滿）約 91 分鐘，仍小於 100 分鐘牆鐘，但餘裕只有幾分鐘；通常一輪數秒到數分鐘就結束。

第一層收屍的範圍也收窄了：只收「該輪開始時就在隊列」（已被嘗試過）的請求，之後才到的新請求留給下一個 tick；原因 `timed_out` 只給真的逾時，其餘一律 `error`。細節見 `scripts/tp-request-contained/README.md`。


## 補充（2026-10-31 自 GLOSSARY 併入）

這幾條原本寫在詞彙表裡，是終結行為的約定而不是詞彙：

- **第一次確立的終結狀態與原因不被後來的通知改寫。** request 先終結，健檢與筆記再各自獨立收尾；收尾時關聯查詢或寫入暫時失敗，可重送終結通知補做。
- **已保存的健檢 findings 不重新解析成空資料；遲到的回覆不復活 request**，筆記沿用既有的 generation 與人工資料保護。
- **對話端把「停止等待」當中性態，真正的失敗保留失敗態。** 完成但沒有 reply 也不再等待；終結後仍以原 request 身分接收遲到回覆，合併進原泡泡、不重新鎖住輸入框。
- **未完成的回報要能自己補回。** 定期及切回頁面時補讀可見的未完成請求；暫時的讀取失敗保留已知狀態並重試。
