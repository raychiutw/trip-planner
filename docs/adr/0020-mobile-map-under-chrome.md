# ADR-0020：手機地圖鋪到標題列與景點卡後方，卡片抬高露出 Google 標示

- **Status**：Accepted（2026-12-22，owner 決定 Web 以 App 0.52.0 為準統一）。取代 #1330「地圖停在景點卡上方」在手機的部分，桌機不變。
- **來源**：#1895。

## Context

App 的地圖是全版的，行程下拉、Day 列與景點卡疊在上面；Web 手機的地圖夾在標題列與景點卡之間。Google 政策規定標誌與版權標示不可遮住或改動，而 Maps JavaScript API 沒有等同原生 SDK 的 map padding，標示固定在地圖容器最底。

## Decision

- 手機（≤760px）的地圖容器從畫面最頂鋪到底部分頁列上緣，標題列、Day 列、景點卡疊在地圖上。
- 景點卡下緣離地圖底 30px，露出 Google 標誌（26px）與版權列。
- 自動縮放與聚焦標記以實際量到的疊層高度當邊距；地圖按鈕跟著景點卡高度往上移。
- 標題列與卡片列的空白處不攔截手勢，仍可拖動地圖。

## Considered Options

- **用 CSS 把 Google 的標示往上搬**：可以連底部分頁列後方都是地圖，但依賴 Google 未公開的 DOM，且可能算改動標示，不採用。
- **桌機一起改**：owner 指定桌機沿用既有版面。

## Consequences

- 底部分頁列後方是頁面底色，不是地圖，這點與 App 不同。
- 疊在地圖上的文字對比要用淺色與深色地圖各量一次，由 `tests/e2e/root-toolbar-1892.spec.js` 守；版面由 `tests/e2e/align-app-1895.spec.js` 守。
