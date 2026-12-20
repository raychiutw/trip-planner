# ADR-0017：主 tab 改為五個，加入分帳

- **Status**：Accepted（2026-12-20，#1827 調整留言與 #1828 原型 owner 確認）。取代 DESIGN.md「Primary IA：4-tab」的固定四個（2026-07-23 grill v2 ②）與 flutter 的 ADR-0010「主 tab 固定四個」。
- **來源**：分帳 grill（#1827）；原型 #1828；實作 #1847（web）。

## Context

主 tab 自 2026-07-23 起固定為四個（行程／地圖／收藏／Bot），帳號移到 header 圓圈。分帳是依行程的功能，要跟行程、地圖一樣跟著目前行程（active trip）切換，也要能從任何地方一步到達。放進行程頁的選單會讓它變成行程明細的子頁，失去「隨時看我欠誰多少」的入口。

## Decision

- 主 tab 是五個，順序：**行程／地圖／分帳／收藏／Bot**。預設仍停在行程；Bot 在桌機側欄最下面。
- 分帳 tab 依目前行程顯示：`/expense` 轉到目前行程的 `/trip/:id/expense`；沒有任何行程時顯示建立行程的引導。trip switcher 與側欄行程列在分帳 tab 會留在分帳。
- 分帳頁不掛在需要整趟行程天數的版面（`TripLayout`）下；在分帳頁時行程 tab 不亮。
- Web 的呈現沿用既有斷點：寬度 <720 用底部膠囊，720–1023 用頂部列，≥1024 用側欄。
- 分帳字符以 App 的 `CupertinoIcons.arrow_right_arrow_left_circle_fill` 為準，Web 是 `nav-split`／`nav-split-fill`。
- App 在最大字級時標籤字級封頂 1.35 倍，長按出現放大提示（T3）；Web 與 App 有差異時以 App 為準。

## Consequences

- 手機膠囊多一格，窄螢幕與放大字級時每格更擠；膠囊本身的可縮規則不變，200% 縮放仍要看得到頭尾分頁（設計守門涵蓋）。
- 新增依行程的 tab 時，只需在 `navItems.ts` 的 tab 定義補上 `tripHref`，側欄行程列、切 tab 與頁面標題都由它推導（#1831）。
