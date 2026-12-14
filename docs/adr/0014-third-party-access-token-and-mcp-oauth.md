# ADR-0014：第三方存取＝存取權杖與 MCP OAuth 並行，只限公開 MCP，存取範圍與成員角色取交集

- **Status**：Accepted（模型；2026-12-11 `/grill-with-docs`）。
- **來源**：[研究](../research/2026-12-11-third-party-token-mcp-musebot.md)（MuseBot 原始碼、MCP 規範 2026-07-28、Claude 連接器文件）。

## Context

使用者要讓第三方工具（MuseBot、Claude 等）以自己的身分存取行程。兩類 client 的能力不同：MuseBot 沒有瀏覽器，只能在設定檔帶靜態 header，OAuth 只支援 client_credentials；Claude 等標準 MCP client 照 MCP 授權規範走 OAuth 2.1（授權碼＋PKCE），用 CIMD 註冊。api 現有的 `restrictTrip` 受限 token 在 `hasTripScope` 會跳過 scope 檢查，現有 access token 也以明文存放。

## Decision

- **兩種憑證同一階段上線**：**存取權杖**（給 MuseBot 這類只能帶 header 的工具）與**完整 MCP OAuth**（給標準 client）。只做一種會擋掉另一類 client。
- **只能用在公開 MCP（`/mcp`）**：存取權杖與 MCP OAuth 簽發的 token 不能打 REST `/api/*`；web／App 的 token 也不能打 `/mcp`。符合 MCP「token 只給發給它的服務用、禁止 passthrough」。公開 MCP 的工具內部轉呼叫既有 REST 路由，沿用全部權限檢查。
- **存取範圍與成員角色取交集**：存取範圍（`trips:read`／`trips:write`／`trips:delete`／`trips:manage`／`favorites:read`／`favorites:write`，預設只有 `trips:read`）只是上限，實際能做的事由當下的成員角色決定，依現行程式碼（owner、member 可寫，viewer 唯讀）。帳號層級操作（改密碼、刪帳號、管理憑證）不在任何存取範圍內。共享行程比照角色，不另要求同意；受管制入口照 ADR-0012 由 server 檢查。
- **不重用 `restrictTrip`**：它會讓「限定單一行程的唯讀」也通過寫入檢查。行程範圍（全部或指定行程）另行記錄，權杖一律帶明確的存取範圍。
- **存取權杖只存雜湊、必有到期**：獨立資料表，不放進存明文的 `oauth_models`。
- **OAuth 延伸自建的 D1 授權伺服器**：補 Protected Resource Metadata、`resource`／audience 驗證、`iss`；client 註冊只做 CIMD 與預先註冊，不做 DCR（規範已列為 deprecated）。探索文件必須宣告 `client_id_metadata_document_supported: true`，`token_endpoint_auth_methods_supported` 含 `"none"`，否則 Claude 會退回 DCR 而連不上。
- **補充決定（2026-12-11，prototype 簽核時）**：
  - 第三方工具看到的資料，其他成員的 email 與緊急聯絡人電話一律遮罩，只留顯示名稱（比照 ADR-0012 資料最小化）；使用者本人的資料照給。
  - OAuth 同意頁照 client 要求的存取範圍**預設勾選**，使用者可取消；至少保留 `trips:read`。
  - `trips:manage` 的意思是「管理成員、邀請與分享連結」；分享連結歸管理而非一般寫入，因為它會把行程公開。
  - 建立行程與封存行程歸 `trips:write`，封存限 owner；行程範圍為「指定行程」的憑證不能建立行程。
  - 給第三方的工具不含：回覆 AI 請求（`updateRequest`，會偽造系統行為）、稽核回滾。
- **補充決定（2026-12-14，#1816）**：
  - 連線流程不再區分個人／群組 bot，移除群組 bot 警告。
  - 存取範圍預設只勾 `trips:read`，行程範圍預設全部行程。
  - 最後一步改給「網址＋存取權杖」與不含權杖的「複製給你的 Bot 看」，不再提供含權杖的設定範例。
- **網址沿用 `workers.dev`**：公開 MCP 的網址就是第三方設定裡的 canonical resource，之後換網域，所有第三方設定都要改。

## Considered Options

- **只做存取權杖**：最快，但不符合 MCP 授權規範的 SHOULD，Claude 等標準 client 無法自動接入。
- **只做 OAuth**：最合規，但 MuseBot 接不上。
- **個人 confidential client＋client_credentials**：MuseBot 的 `oauth` 欄位能用，但 client_secret 本質還是長效憑證，而且要改變現有 client_credentials「不綁使用者的服務 token」語意。
- **導入 `workers-oauth-provider`**：已合規，但用 KV 存狀態，會與 D1 的 client 註冊變成兩套。
- **重用 `restrictTrip` 做行程限定**：省事，但會讓唯讀權杖能寫。

## Consequences

- MuseBot 這類群組 bot 共用一組憑證：群組成員都能用建立者的權限。建立畫面的處理見補充決定（2026-12-14，#1816）。
- 第三方請求從 Anthropic 等平台的共用 IP 來，限流要以憑證為單位，不能以 IP 為單位；`Origin` 驗證不能把沒帶 `Origin` 的伺服器端請求一律擋掉。
- web 與 App 都要新增「存取權杖」與「已連結的應用」管理頁；OAuth 同意頁只在 web。新頁面先走 prototype gate。
- 現有 access token 明文存放的問題另開票，不在本次範圍。
