# 內容規則

- 繁體中文台灣用語，日文店名保留原文
- `days[].label` 行程名稱不超過 8 個字
- 用餐時段 1.5 小時，每餐三選一，標註營業時間，可預約者附連結
- `travel` 必須含交通類型（`car`/`train`/`walking`/`bus`/`flight`）+ 描述（含分鐘數如「約40分鐘」）

## MD 連動

- `days` 變動 → 同步重建 `checklist.md`、`backup.md`、`suggestions.md`
- 確認 travel 描述含分鐘數（供 `calcDrivingStats()` 計算）
- 確保無已刪除景點殘留、無遺漏新增景點提醒

## Skill 清單

行程資料技能已退場（ADR-0018）；tp skill 只留 `/tp-daily-check`（在 trip-planner-agent repo）。
