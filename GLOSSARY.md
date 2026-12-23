# Context — Tripline 領域詞彙

這份是 **ubiquitous language**：agent 與人在 issue 標題、重構提案、測試名稱、commit 訊息裡都用這裡的詞，不要飄到同義詞。

只定義「叫什麼、是什麼、別叫什麼」，不放實作。資料模型與架構決策 → `ARCHITECTURE.md`、`docs/adr/`｜UI/UX 規範 → `DESIGN.md`｜待做需求與規格 → GitHub Issues

---

## 行程結構（時間軸）

| 詞 | 意思 |
|---|---|
| **trip（行程）** | 一趟旅行。擁有者是建立它的使用者。 |
| **destination（目的地）** | 一趟行程可有多個目的地。 |
| **day（天）** | 行程的某一天。飯店是一般停留點（entry），訂房資料在行程筆記。 |
| **entry（條目）** | 某一天時間軸上的一格。**entry 沒有自己的名稱** —— 顯示名稱來自它的正選 POI。 |
| **segment（車程 / 交通段）** | 兩個相鄰 entry 之間的移動。由系統算出，或使用者手填。可帶一則**交通說明**（例如「10:05 特急」），隨行程公開，不放私人訂位資訊。 |

**entry intake**：
後端「在某一天建立 entry 並掛上正選／備選 POI」的唯一入口。單筆新增、批次建立與整日替換共用同一套欄位規則。
_Avoid_: 在 handler 直接寫 entry 與 POI 關聯；與前端的「entry 變更」是不同層。

**行程建立**：
匯入與分享 clone 產生新行程的完整寫入流程。來源驗證、可見性與授權由各入口負責。

**entry 變更**：
前端改動 entry 的動作集合。成功後通知畫面更新並重算車程，失敗不重算。
_Avoid_: 頁面或元件自己發更新事件、自己觸發重算；與後端的「entry intake」是不同層。

**segment 生命週期**：
車程的讀取、缺口判定與「待更新」狀態。只有成功的讀取能證明缺口；失敗的讀取不視為空資料。entry 儲存成功與車程重算成功是兩件事。

## POI 與正選／備選

| 詞 | 意思 |
|---|---|
| **POI** | 地點主檔，以 Google `place_id` 為唯一識別。是**跨行程共用的唯讀主檔**，不存任何行程專屬的客製。 |
| **正選（master / primary）** | 一個 entry 掛的主要 POI。 |
| **備選（alternate）** | 同一個 entry 的候補 POI。 |
| **POI 關聯** | POI 之間的多對多關係（例：某景點附近的餐廳）。 |
| **favorite（收藏）** | 跨行程的願望清單。**不是** entry、不屬於任何一天。 |

> **行程專屬的自由文字不寫進 POI 主檔。** entry 說明、POI 備註與預訂都屬於行程。預訂（reservation）是**純文字訂位註解**，不放 JSON。

## 協作與存取

| 詞 | 意思 |
|---|---|
| **permission（權限）** | 誰能看／改哪個 trip。 |
| **成員角色** | 帳號在某個 trip 裡的角色：**owner**、**member**、**viewer**。owner 與 member 可改 entries，viewer 唯讀（2026-12-11 依現行程式碼校正）。 |
| **companion（旅伴）** | 被授權的協作者，即 owner 以外有成員角色的人。能做什麼由**成員角色**決定。 |
| **invitation（邀請）** | 尚未接受的協作邀請。 |
| **share（分享）** | 未登入可讀的分享連結。 |

### 第三方存取（2026-12-11 grill 釘）

**第三方工具**：
不是 Tripline 自家 web、App、agent 的外部程式，例如 MuseBot、Claude，經使用者授權後以使用者的身分存取行程。
_Avoid_：外掛、整合

**Bot**：
介面上對第三方工具的稱呼（root tab「Bot」、「請你的 Bot 處理」）。領域與文件仍用「第三方工具」。Tripline 不自己跑 AI，AI 工作都由使用者的 Bot 透過公開 MCP 直接讀寫完成（2026-12-11，[ADR-0015](docs/adr/0015-retire-builtin-ai-bots-write-directly.md)）。
_Avoid_：AI 助理、Tripline AI

**公開 MCP**：
api 在 `/mcp` 提供給第三方工具的 MCP 服務。
_Avoid_：「MCP server」單獨講

**連線方式**：
接上 Bot 的兩種方式的統稱：**登入授權**與**存取權杖**。介面依連線方式說明與標示，不以特定工具（Claude、MuseBot）當流程分支、標題或唯一說明，需要時只當「例如…」舉例（2026-12-12 業主修正，#1797）。
_Avoid_：依工具分流（「Claude 連接器」「MuseBot 設定」當標題）

**登入授權**：
一種連線方式：使用者在 Bot 那邊用 Tripline 帳號登入，透過 OAuth 同意畫面授權。不用複製權杖。適合支援 MCP 登入授權的 AI 助理，例如 Claude、ChatGPT。介面類型標籤「登入授權」。
_Avoid_：OAuth 連結、已連結的應用、已授權 App、連接器

**存取權杖**：
一種連線方式：使用者自己產生、貼進 Bot 設定 Authorization header 的長效憑證，只能用在公開 MCP，可隨時撤銷。適合只能填固定 header 的 Bot 或自動化工具，例如 MuseBot、群組聊天 bot、自己寫的腳本。介面類型標籤「存取權杖」。
_Avoid_：API key、金鑰、token（單獨講）、PAT（只在英文語境用）

**我的 Bot**：
Bot 分頁上使用者已接上的 Bot 清單：登入授權與存取權杖合成一張，用類型標籤區分，兩種都可撤銷。不列已撤銷、已過期的存取權杖與已停用的應用。
_Avoid_：已連結的應用程式、存取權杖頁（帳號設定的舊入口，2026-12-12 移到 Bot 分頁）

**接上新的 Bot**：
從 Bot 分頁新增 Bot 的入口與逐步流程：先選連線方式，登入授權在 Bot 那邊登入同意，存取權杖會建立一組權杖貼進 Bot 設定。
_Avoid_：建立存取權杖（只是其中一種結果）、新增連接器

**存取範圍**：
使用者委派給第三方工具的上限（scope），例如只能讀行程。實際能做的事是存取範圍與成員角色的交集，永遠不會超過帳號本身。帳號層級的操作不在任何存取範圍內。
_Avoid_：權限（那是 permission）、授權範圍

**行程範圍**：
存取權杖或登入授權能碰的行程：「全部行程」（每次請求時即時判定，含之後新建或加入的行程）或「指定行程」。

## 分帳（2026-12-20 grill 釘，規劃中）

旅伴在一趟行程裡記錄誰先墊了錢，最後算出誰該付誰多少。

| 詞 | 意思 |
|---|---|
| **分帳** | 這整個功能在介面上的名字。 |
| **分帳成員** | 參與一趟行程分攤的人。可以只是一個名字，也可以對應到行程的 owner 或 companion。_Avoid_：分擔角色（會跟「成員角色」混淆）、旅伴（companion 專指有帳號的協作者） |
| **支出** | 一筆由某人先付的共同花費。_Avoid_：費用、帳目 |
| **付款人** | 先付這筆支出的那位分帳成員。一筆支出只有一位付款人。_Avoid_：墊款人 |
| **分攤** | 一筆支出由哪些分帳成員、各負擔多少。方式有均分、指定金額、百分比、份數。_Avoid_：拆分 |
| **結算** | 依目前所有支出與還款，算出誰該付誰多少，並把轉帳次數減到最少。隨時可看，不鎖定。_Avoid_：對帳 |
| **還款** | 一筆分帳成員之間實際還錢的記錄，會計入結算。_Avoid_：付款（會跟付款人混淆） |
| **本國幣別** | 行程成員自己國家的錢，一趟行程設定一種。_Avoid_：原貨幣、原幣（原幣容易被理解成一筆支出原本用的幣別） |
| **旅行幣別** | 這趟行程會用到的外幣，可以有多種，依目的地建議。 |
| **預設幣別** | 旅行幣別裡排第一的那一種，新增支出時預設帶入。 |
| **結算幣別** | 把各幣別合併結算時換算成的幣別。匯率由使用者在結算時輸入，存在分帳設定裡。 |
| **分帳設定** | 一趟行程的本國幣別、旅行幣別、結算幣別與匯率。屬於分帳，不是行程本身的資料，所以分享連結看不到。 |

## 行程筆記

行程層級的資訊：航班、住宿、預訂、行前須知、緊急聯絡，以及 Bot 寫入的項目。**人工維護的項目不可被 Bot 覆蓋**。刪除項目不留排除記錄，Bot 之後可以再新增（2026-12-12 起「已排除項目」退場）。

## 稽核與維運

| 詞 | 意思 |
|---|---|
| **audit_log** | **行程資料變更**稽核。rollback 功能讀它。 |
| **auth_audit_log** | **登入／OAuth 事件**稽核。**與 `audit_log` 是兩張不同的表，不要混用。** |
| **api_logs** | 錯誤日誌。 |

---

## 介面與互動

同一塊畫面在 code、`DESIGN.md`、對話裡有 sheet / panel / modal / 右欄 / 第三欄 / 面板 六種叫法，指的卻不是同一件事。這裡按**角色**定名 —— 角色跨手機／桌機都成立，位置不成立（桌機預設兩欄，只有行程與地圖情境才有第三欄；同一個東西在手機上根本不是欄）。

**操作面板**：
從行程詳情鑽進去的一項操作所在的表面（編輯行程、加景點、換景點…）。桌機呈現為側邊面板、手機為整頁下鑽 —— **同一個概念、兩種呈現**。
_Avoid_: 指稱這個概念時不要用 右欄／第三欄／sheet／L2 modal（那些是版面位置，桌機才有、手機不成立）

**行程 sheet**：
陪著行程詳情一起顯示的情境輔助面（地圖）。是**陪襯**不是操作。
_Avoid_: 側邊欄、右欄、地圖欄

**bottom sheet**：
手機上由畫面下方浮出的暫時性覆蓋層，關掉就回到原處、不改變所在頁面。
_Avoid_: 抽屜、彈窗、浮層

**對話框**：
置中、有 backdrop、**必須回應才能繼續**的中斷式覆蓋層（確認刪除、輸入、衝突提示）。
_Avoid_: 彈窗、popup、面板、modal（中文行文時）

**行內警示**：
嵌在內容流裡、不中斷操作的警示訊息。它**不是**面板也不是對話框。
_Avoid_: 警示面板、alert panel

**堆疊層級**：
使用者從行程詳情往下鑽了幾層。第一層只給「關閉」，更深層才給「返回上一層」。
_Avoid_: 深度、L2/L3（口語可用，寫文件時用「第一層／更深層」）

**導覽 tab（三種別搞混，2026-07-24 grill 釘）**：
- **root tab（主 tab）**：底部 5-tab 導覽（行程／地圖／分帳／收藏／Bot；分帳 2026-12-20 grill 定案，ADR-0017），app 的 primary IA；預設停在行程（2026-12-11）。**常駐**（捲動不隱；只有手機鍵盤彈出時才收起）。
- **Day tab（日期 tab）**：行程明細與地圖**共用**的日期切換列（全部／Day 1–N）。視覺比照 root tab。
- **trip switcher（選擇行程下拉）**：titlebar「行程名稱 + ⌄」，切換 **active trip**。行程、地圖、分帳三個 tab 都以 active trip 為準；上次檢視的行程不等同 active trip。
- **trips 篩選 tab**：行程清單頁的 全部／我的／共編／已歸檔，只出現在行程清單頁。
- **行程歸檔**：只改清單分類，不撤銷行程權限、不改內容。
_Avoid_: 「**POI tab**」—— 歧義（曾同時被拿來指 Day tab 與收藏頁篩選），一律改叫 **Day tab**；收藏頁的類型／地區是「收藏篩選」，不是 tab。

> **單獨寫「sheet」是有歧義的** —— 它可能指行程 sheet、bottom sheet，或版面裡裝這些東西的槽位。文件與 issue 裡要指名是哪一個。版面本身（幾欄、怎麼排）屬 `DESIGN.md`，不在本詞彙表。

---

## 三個專案與角色（2026-10-31 grill 釘，拆分進行中）

三個角色各自一個專案。決策與殘留風險見 [ADR-0011](docs/adr/0011-split-web-api-agent-and-bearer-token.md)。

| 詞 | 意思 |
|---|---|
| **web** | 使用者在瀏覽器操作的前端，專案 `trip-planner`。不持有任何後端憑證。 |
| **api** | 對外提供資料與行為的後端，專案 `trip-planner-api`。擁有資料庫結構與對外契約。 |
| **agent** | 跑在擁有者 Mac mini 上的排程服務：每日健檢、清理與資料重新整理等排程，專案 `trip-planner-agent`。2026-12-20 起**不再接受外部連線、不再寄信**（寄信改由 api 直接處理，[ADR-0018](docs/adr/0018-drop-ai-request-residue-mail-via-apps-script.md)）。2026-12-11 起不再執行 AI 工作。_Avoid_：「api-server」「本機 api」（會跟 api 混淆） |
| **舊入口** | 拆分前就存在、與 api 共用同一份資料的舊後端（Pages Functions 的 `/api/*`）。**已於 2026-11-09 刪除**（#1627）；只在歷史文件與 ADR 出現。 |

## 已退場的名字 — 不要再用

hard cutover、**沒有 alias**。grep 不到舊名是正常的，對照這張表改用新名，不要自己加相容層。

| 別用 | 改用 | 何時退場 |
|---|---|---|
| `trip_pois` | `trip_entry_pois` + `poi_relations` | v2.29.0 |
| `trip_days.hotel_poi_id`／「每日住宿」 | 飯店是一般停留點（`trip_entries`） | v2.66.0 |
| `saved_pois` | `poi_favorites`（route `/favorites`、API `/api/poi-favorites`） | v2.22.0 |
| `trip_ideas` | 併入 `poi_favorites`（升為跨行程願望清單） | v2.21.0 |
| `trip_entries.title` | entry 顯示名稱 = 正選 POI 的 `name` | v2.55.22 |
| `trip_segments.mode_source`／「上鎖」概念 | 用 `mode`（`transit` = 手填） | v2.30.0 |
| `trips.owner_email` | `trips.owner_user_id` | v2.21.0 |
| `trip_requests.mode` | 不再 dispatch by mode，改 auto-classify intent | v2.21.3 |
| `pois.google_rating`／`pois.maps` | `pois.rating`／已移除 | v2.19.x |
| `pois.photos` | **全站不做 POI 照片**（DESIGN.md）；欄位已 DROP | v2.55.78 |
| `trip_docs` / `trip_doc_entries` | 行程筆記走 `trip_pretrip_notes` / `trip_emergency_contacts` / `trip_flights` / `trip_lodgings` / `trip_reservations`（migration 0073）。兩張表已 DROP（0094），內容由 0093 搬進 pretrip notes | v2.57.78 |
| request（請求 / AI 聊天）、`trip_requests` 寫入 | Bot 透過公開 MCP 直接讀寫；`trip_requests` 與子表不再寫入 | 2026-12-11（ADR-0015） |
| `trip_requests`、`companion_request_actions`、`trip_note_ai_jobs`、`trip_note_ai_exclusions`；`trip_health_reports.request_id`、`audit_log.request_id`、稽核的「依請求篩選」 | 無（表與欄位 DROP，健檢報告標示由哪個 Bot 產生；稽核不再有請求維度） | 2026-12-21（ADR-0018，#1866） |
| 每日住宿（一天一筆的 hotel）、飯店附屬停車場 | 飯店是一般停留點，訂房資料在行程筆記的住宿 | 2026-12-23（#1899） |
| AI 操作授權、`tripline-tp-request` | 第三方工具的存取範圍（ADR-0014） | 2026-12-11（ADR-0015） |
| AI 資料同意、同意版本、資料同意狀態、受管制入口、擁有者同意 | 不再由 Tripline 取得 AI 同意；資料交給哪個 AI 由使用者選的 Bot 決定 | 2026-12-11（ADR-0015） |
| 旅伴請求範圍 | 成員角色 ∩ 存取範圍 | 2026-12-11（ADR-0015） |
| agent MCP、request worker | 公開 MCP | 2026-12-11（ADR-0015） |
| 停止等待、殭屍請求、收屍、遲到完成、一次性 ticket | 無（沒有佇列，Bot 寫入立即生效） | 2026-12-11（ADR-0015） |
| 聊天 tab、AI 健檢／AI 生成筆記按鈕 | Bot tab、「請你的 Bot 處理」 | 2026-12-11（ADR-0015） |
| 已連結的應用、帳號設定的「存取權杖」「已連結的應用程式」入口（`/account/access-tokens`、`/account/connected-apps`、`/settings/connected-apps`） | 登入授權；Bot 分頁的「我的 Bot」（舊網址轉到 `/bot`） | 2026-12-12（#1797） |

完整 rename 歷史（含 migration 編號）見 `ARCHITECTURE.md` 的 **Schema / IA Naming History**。
