# ADR-0005：全套切換 Google Maps Platform，不留 fallback

- **Status**：Accepted（v2.23.0 起生效；2026-05-23 owner 明確鎖死）
- **來源**：自 `ARCHITECTURE.md` 的 Key Architectural Decisions 搬入（2026-07-22）

## Context

早期地圖堆疊是 OSM Nominatim + Mapbox + ORS + Leaflet + Haversine 距離估算，資料品質與 license 不一致。

## Decision

Search / Routes / Maps 全部統一到 Google Maps Platform，**舊堆疊整套 ripped out、不留 fallback**。Google `place_id` 成為 canonical POI ID。

## Consequences

- 商業級資料品質 + license 一致。
- **代價**：付費 + 需要額度管理。對應機制見下方「更新（2026-12-13）」。
- **不可回頭**：owner 2026-05-23 明確指示鎖死 Google Maps Platform，禁止切換到 Mapbox / MapTiler / OSM。要離線地圖用 Static Maps，不做 tile cache。
- Runbook：`docs/runbooks/v2.33-migration-deploy-order.md`。

## 更新（2026-12-13，#1803）：停用開關是手動的，自動停用改由每月總額度負責

原本寫的「90% 自動上鎖、50% 自動解鎖」從未實作：每日監控只發警示，不會改停用開關。現況與決定如下：

- **手動停用開關**：trip-planner-api 的 `app_settings.google_maps_locked`（`src/lib/maps-lock.ts`），只能由 ops 端點 `POST /api/admin/maps-lock` 手動開關。開啟時伺服器端的 Places／Routes 查詢回 503 `MAPS_LOCKED`。保留給緊急狀況（例如 key 外洩）。
- **自動停用＝API 的每月總額度**（trip-planner-api#142）：每個 Google Maps 計費方法每月最多用到 Google 的免費次數，API 在呼叫 Google 前先在 D1 累計本月用量，用完就不再呼叫 Google，回 503 `MAPS_QUOTA_EXHAUSTED`「本月查詢額度已用完」並附恢復日期，下個計費月份（太平洋時間月初）自動恢復。排程與「重新檢查」也計入。
- **網頁地圖**由瀏覽器直接呼叫 Google，伺服器端的開關與計數擋不到；網頁載入地圖前先向 API 登記一次，本月額度用完就不載入地圖（#1810）。App 的地圖屬於免費且不限量的 Maps SDK，不計數。
- **Google Cloud 端不設每日配額**。只設預算警示 TWD 160／月（約 USD 5，帳單幣別是 TWD），在 50%／90%／100% 寄信通知；預算警示只通知、不會停用服務。
- **已知取捨**：沒有 Google 端的硬上限，若計數程式出錯，費用只剩預算警示會通知。
- 每日監控（`trip-planner-agent` 的 quota monitor）照常在 80%／90% 發 Telegram 警示。各服務的額度、超量行為與對策見 [`docs/third-party-quotas.md`](../third-party-quotas.md)。
