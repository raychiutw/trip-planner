# 「接入第三方工具」：使用者權杖、Tripline MCP server 與 MuseBot 接入

日期：2026-12-11　　範圍：只讀研究，未修改任何程式碼，也沒有 commit

## 問題

owner 想新增「接入第三方工具」功能：使用者在 Tripline 生成權杖（token），讓 MuseBot 等外部工具接入，並把 Tripline 做成 MCP server 給這些工具用。本研究用一手來源回答五件事：

1. MuseBot 是哪個專案、它怎麼接外部 MCP server（transport、設定格式、header／token、OAuth）。
2. MCP 最新版規範對 Streamable HTTP 與授權（Authorization）的要求，以及靜態權杖是否被允許。
3. 在 Cloudflare Worker（Hono）上實作 MCP server 的官方做法。
4. 個人存取權杖（PAT）設計的一手參考。
5. 現有 trip-planner-api 的 auth 架構哪些能重用、哪裡會衝突、要改哪些地方。

**分類標籤**（來源互相拉扯時分開寫）：
- **【規範要求】**：MCP 規格、RFC 的 MUST／SHOULD 等明文。
- **【MuseBot 實況】**：MuseBot 原始碼與官方文件實際的行為。
- **【推論】**：我的判斷，不是來源明文。
- **【owner 決策】**：來源沒規定或需要取捨，要 owner 拍板。

**版本基準**（全部是 2026-12-11 當天抓的）：
- MuseBot：`yincongcyincong/MuseBot` commit `46663c7`（2026-12-10）。
- MCP 規格：**2026-07-28**（目前的 current 版本，不是 2025-06-18 或 2025-11-25）。
- MCP TypeScript SDK：`modelcontextprotocol/typescript-sdk` commit `afbf9de`（v2 分包：`@modelcontextprotocol/server` 2.5.0、`@modelcontextprotocol/hono` 2.0.2；舊的 `@modelcontextprotocol/sdk` 是 1.32.2）。
- `cloudflare/workers-oauth-provider` commit `f6ce02e`（npm 1.4.2）。
- `cloudflare/agents` commit `680e16e`（npm `agents` 0.36.0）。
- MCP Go SDK v1.8.0（MuseBot 依賴的版本）。
- trip-planner-api `78d4c9b`（2026-12-05）、trip-planner-agent `02c25be`（2026-11-15）。

## 結論摘要

### 一、MuseBot 的接入方式：靜態 header 最實際，OAuth 只有 client_credentials

- **【MuseBot 實況】專案確認是 `yincongcyincong/MuseBot`**。這是 GitHub 上唯一的 LLM 聊天機器人同名專案（1.8k stars，「Agent for Telegram, Discord, Slack, Lark…」）。其他同名 repo 都是音樂機器人、MuseScore 機器人或空專案，見 D 節候選表。
- **支援的 transport**：stdio、legacy HTTP+SSE、Streamable HTTP 三種。它用官方 MCP Go SDK v1.8.0 實作。
  - 遠端 URL 的 transport 不靠設定指定，而是**啟動時對 URL 發一次 GET 自動判斷**：回 `text/event-stream` 就當 SSE，其他一律當 Streamable HTTP。
  - Go SDK v1.8.0 會先試 2026-07-28 的 `server/discover`，失敗才退回 `initialize`。所以 Tripline 只做新版 Streamable HTTP 也接得上。
- **設定格式**：`mcp.json` 的 `mcpServers.<name>`，欄位有 `command`／`args`／`env`（stdio）、`url`／`headers`（遠端）、`type`、`disabled`、`oauth`。
  - **`headers` 是任意的靜態 HTTP header map**，SSE 與 Streamable HTTP 每個請求都會帶上。要接 Tripline，填 `"headers": {"Authorization": "Bearer <token>"}` 就能用。
- **OAuth 只有 client_credentials**（`oauth.client_id`、`client_secret`、`scopes`、`auth_server_metadata_url`），而且只套用在 Streamable HTTP。
  - 它從 `auth_server_metadata_url` 讀出 `token_endpoint` 後換 token，401 或 403 就丟掉快取的 token 重拿。
  - **不支援 MCP 的授權碼流程**：沒有 PRM 探索、PKCE、瀏覽器授權，也不送 `resource` 參數。原始碼註明「headless bot 跑不了授權碼流程」，`redirect_url`／`pkce_enabled` 只為相容舊設定而保留，執行時忽略。
- **兩個風險會直接影響 Tripline 的設計**：
  1. **MCP 連線是整個 bot process 共用**。任何能跟這個 bot 對話的人，都等於在用你填進去的 Tripline 權杖。
  2. **權杖以明文存在 `mcp.json`（檔案權限 0644）**。另外它每 10 秒 ping 一次每個 MCP server，對 Tripline 是固定的請求量。

### 二、MCP 授權規範的關鍵結論（2026-07-28）

1. **【規範要求】授權本身是 OPTIONAL。** 但用 HTTP transport 而且要做授權時，**SHOULD** 遵循 MCP Authorization；stdio **SHOULD NOT** 走這套，而是「從環境取得憑證」。
   - 規格沒有任何一句提到 API key 或 PAT。所以「靜態 Bearer PAT」不違反 MUST，但**偏離了 SHOULD**，不能宣稱符合 MCP Authorization。
   - Cloudflare 的 workers-oauth-provider 文件也明講：外部 API key／PAT 是「進階相容功能，不是正常的 MCP 授權流程」。
2. **【規範要求】要做標準 MCP 授權，Tripline 必須補上這些：**
   - MCP server（資源伺服器）**MUST** 提供 RFC 9728 Protected Resource Metadata（PRM），401 時以 `WWW-Authenticate: Bearer resource_metadata=…` 指過去。
   - 授權伺服器 **MUST** 實作 OAuth 2.1（授權碼＋PKCE S256），並提供 RFC 8414 或 OIDC Discovery 至少一種。
   - Client 註冊：**SHOULD** 支援 Client ID Metadata Documents（CIMD）。RFC 7591 動態註冊（DCR）在 2026-07-28 **已列為 Deprecated**，只為相容保留。
   - Client **MUST** 在授權與換 token 請求帶 RFC 8707 的 `resource`；server **MUST** 驗證 token 的 audience 是自己。
   - 規格**禁止 token passthrough**：server 不得接受、也不得轉送不是發給自己的 token。
   - 新增 RFC 9207 的 `iss`：授權伺服器 SHOULD 帶，client MUST 驗證。
3. **【規範要求】Streamable HTTP 在 2026-07-28 大改。**
   - **協定層 session（`Mcp-Session-Id`）、GET 串流、SSE 續傳都移除了**，整個協定變成無狀態。每個請求都在 `_meta` 帶版本與 client capabilities，HTTP 上另要求 `MCP-Protocol-Version`、`Mcp-Method`、`Mcp-Name` header。
   - 只需一個支援 POST 的 MCP endpoint。**MUST** 驗證 `Origin`，不合法要回 403。
   - 這對 Cloudflare Worker 很友善：不需要 Durable Object 保存 session。
4. **【規範要求】Security Best Practices 的重點。**
   - Confused deputy：MCP proxy 用靜態 client ID 時，必須逐 client 取得同意。
   - Token passthrough：明文禁止。
   - 舊版的「session hijacking」在新版改名為 **State Handle Hijacking**：持有 handle 不等於通過認證，handle 要綁使用者。
   - Scope 最小化：初始只給低風險的讀取，需要時再 step-up。

### 三、Cloudflare Worker 上的官方做法很成熟

- **【推論，依官方文件】最直接的路是官方 TS SDK v2。**
  - `createMcpHandler(factory)` 是無狀態的 web-standard handler，每個請求建立一個新的 `McpServer`；`export default` 就能部署到 Workers。
  - Hono 有官方的 `@modelcontextprotocol/hono`：`app.all('/mcp', c => handler.fetch(c.req.raw, { authInfo, parsedBody }))`。
  - 驗 token 用 `requireBearerAuth({ verifier, requiredScopes, expectedResource })`。`verifyAccessToken` 可以接自家任何驗證邏輯，包括 PAT 查表。
  - 預設 `legacy: 'stateless'`：2025 年那一代的舊 client 也能用。
- Cloudflare `agents` 的 `createMcpHandler`（`agents/mcp/server`）是同一套 SDK v2 的包裝。舊的 `McpAgent`（Durable Object）已標 deprecated。
- **`workers-oauth-provider`** 已對齊 MCP 2026-07-28，含 PRM、CIMD、DCR、RFC 8707、9207，token 只存雜湊。
  - 但它用 **KV** 存狀態（`OAUTH_KV`），**原始碼找不到 client_credentials grant 的實作**（grep `src/` 沒有命中）。
  - 而且它會跟 trip-planner-api 既有、用 D1 實作的 OAuth server 重疊。

### 四、PAT 設計的一手共識

| 主題 | 共識 | 來源 |
|---|---|---|
| 儲存 | 不存明文，存雜湊或加密 | RFC 6819 §5.1.4.1.3；workers-oauth-provider storage schema |
| 前綴 | 用固定前綴標示類型；GitHub secret scanning 夥伴計畫建議「唯一前綴＋高熵＋32 位元 checksum」 | GitHub 文件 |
| 範圍 | 最小權限，限定 audience 與資源／動作 | RFC 9700 §2.3；GitHub fine-grained PAT「只選特定 repo」、權限分 read／write／admin |
| 到期 | bearer token 宜短效；GitHub 預設 30 天、最長 366 天或 none（組織可設上限），一年沒用自動刪除 | RFC 6750 §5.3；GitHub 文件 |
| 撤銷 | 有撤銷端點 | RFC 7009 |
| 狀態查詢 | 可用 introspection 查 active 與否 | RFC 7662 |
| 傳輸 | 一律 TLS，不放 URL query | RFC 6750 §5.3；MCP 規格明文禁止 query string |
| 竊用防護 | sender-constrained token（DPoP／mTLS） | RFC 9700 §2.2.1 SHOULD |

最後一列的 DPoP，**MuseBot 的靜態 header 做不到**。

### 五、對照現有程式碼（【推論】）

**可以重用的部分：**
- `bearerAuth`／`AuthData` 管線。
- `restrict_trip` 單一行程限制。
- `hasTripScope` 的 `trips:read`／`trips:write`。
- `assertNotTripRestricted`（擋擁有者層級操作）。
- CORS 的 Origin 403。它剛好滿足 MCP 的 Origin 驗證要求。
- `auth_audit_log`、`rate_limit_buckets`。
- `sha256Base64Url`。
- RFC 7009 的 `/api/oauth/revoke`。
- 既有的 client_credentials 與 OIDC discovery：MuseBot 的 OAuth 欄位技術上能直接打。
- agent repo 已有的 15 個 MCP 工具清單。

**會衝突、要先處理的地方：**
1. `hasTripScope` 在 token 有 `restrictTrip` 時直接回 true（`src/lib/permissions.ts:120-130`）。「限定某行程的唯讀 PAT」若沿用 `restrict_trip`，**會被當成可寫**。
2. `scopes === undefined` 被當成第一方 session，等於完整授權。PAT 一定要帶明確的 scopes 陣列。
3. 現有 access token 以**明文當主鍵**存在 `oauth_models`（`src/auth.ts:52-56`）。PAT 若照抄就違反「只存雜湊」，要另開表或另一條雜湊查詢路徑。
4. client_credentials 發的是 `user_id = null` 的 service token。它讀不到任何使用者行程（`hasPermission` 對 service token 回 false），所以 MuseBot 的 OAuth 欄位要能用，得改語意。
5. `legacyGates`（api_logs 與 companion 白名單）只掛在 `/api/*`。MCP endpoint 放在 `/mcp` 會漏掉 api_logs。
6. 依 wrangler 註解推測帳號是 Workers Free：每個請求 CPU 10 ms、每天 10 萬請求，MuseBot 每 10 秒一次 ping 會吃配額。

## 詳細章節

### A. MuseBot（【MuseBot 實況】）

#### A1. 原始碼證據（commit `46663c7`）

| 主題 | 原始碼事實 | 位置 |
|---|---|---|
| 依賴 | 官方 Go SDK `github.com/modelcontextprotocol/go-sdk v1.8.0`，取代舊的 `mcp-client-go` 包裝 | `go.mod:28`；`mcpclient/client.go:1-7` |
| 設定根 | `{"mcpServers": {<name>: MCPConfig}}` | `mcpclient/param/param.go:22-25` |
| 設定欄位 | `command`、`args`、`env`、`url`、`headers`（`map[string]string`）、`type`、`description`、`disabled`、`oauth` | `mcpclient/param/param.go:29-43` |
| OAuth 欄位 | `client_id`、`client_secret`、`scopes`、`auth_server_metadata_url`（RFC 8414 文件 URL）；`redirect_url`／`pkce_enabled` 註明「headless bot 跑不了授權碼流程，只為相容保留，執行時忽略」 | `mcpclient/param/param.go:45-61` |
| transport 判斷 | 有 `type` 就用 `type`；有 `command` 就是 stdio；否則是 http | `mcpclient/client.go:676-684` |
| SSE 與 Streamable HTTP | 啟動時對 `url` 發一次 GET（逾時 5 秒、**不帶設定的 header**）。`Content-Type` 是 `text/event-stream` 就當 SSE，其他一律當 Streamable HTTP；只有連線錯誤才失敗 | `mcpclient/client.go:698-712`、`109-122` |
| transport 建立 | stdio 用 `mcp.CommandTransport`，`env` 併進子程序環境；SSE 用 `SSEClientTransport`＋header；Streamable HTTP 用 `StreamableClientTransport`＋header＋`OAuthHandler` | `mcpclient/client.go:215-245` |
| header 注入 | 自訂 `RoundTripper` 對**每個請求** `Header.Set` 設定的所有 header | `mcpclient/client.go:267-297` |
| OAuth 實作 | 只有 `clientCredentialsHandler`：從 metadata 讀 `token_endpoint`，用 `golang.org/x/oauth2/clientcredentials` 換 token；`Authorize()`（收到 401／403）時丟棄 token source 重拿。**沒有 `resource` 參數**（`EndpointParams` 未設） | `mcpclient/oauth.go:16-106` |
| 共用範圍 | `var mcpClients sync.Map`：「整個 process 一份」的 server 名稱→連線登錄表，不分聊天使用者 | `mcpclient/client.go:44-45` |
| keepalive | 每 10 秒 ping 每個 server。2026-07-28 的 Go server 移除了 ping、會回「method not found」，MuseBot 把它當成「還活著」 | `mcpclient/client.go:31`、`434-489`、`555` |
| 協定版本 | Go SDK v1.8.0 的 `Connect` 先試 `server/discover`（SEP-2575），被拒才退回 `initialize` | go-sdk `v1.8.0` `mcp/client.go:308-345` |
| 誰能改 MCP 設定 | `/task` 裡的 `bot_config` 動作要 `AdminUserIds`；沒設 admin 時一律拒絕 | `robot/config_command.go:40-46` |
| 設定落地 | `mcp.json` 以 `0644` 寫入，權杖是明文 | `robot/config_command.go:432-441`；`http/conf.go:273` |
| 設定路徑 | `-mcp_conf_path` 旗標或 `MCP_CONF_PATH` 環境變數，預設 `conf/mcp/mcp.json` | `conf/tools_conf.go:75`、`97-98` |
| 官方文件範例 | GitHub MCP 用 stdio＋`env.GITHUB_PERSONAL_ACCESS_TOKEN`；遠端只示範 `url`，沒有示範 `headers` | `static/doc/functioncall.md:7-50` |

#### A2. Tripline 接入 MuseBot 的三條路

1. **靜態 Bearer（最可行）**：

   ```json
   { "mcpServers": { "tripline": {
       "url": "https://<api 網域>/mcp",
       "headers": { "Authorization": "Bearer <Tripline PAT>" } } } }
   ```

   【推論】這條路完全不用 OAuth，MuseBot 現有版本就能用。代價是 PAT 是長效 bearer、無法 DPoP 綁定，而且整個 bot 共用。
2. **client_credentials**：MuseBot 的 `oauth` 欄位可以指向 Tripline 的 `/api/oauth/.well-known/openid-configuration`。它只讀 `token_endpoint`，會得到 `/api/oauth/token`。
   - 【推論】但 Tripline 現在的 client_credentials 發的是 service token（`user_id=null`），讀不到使用者資料。
   - 要能用，得新增「綁定使用者的個人 confidential client」語意，見決策 D1 選項 C。
3. **stdio**：寫一支 npm 小程式（stdio MCP server），從 `env` 讀 PAT 再轉打 Tripline API。
   - 這符合規範對 stdio 的建議（從環境取得憑證）。
   - 但使用者要在 MuseBot 主機上裝 Node，而且權杖一樣明文寫在 `mcp.json` 的 `env`。

#### A3. 對 Tripline 設計的直接影響（【推論】）

- **共用身分**：MuseBot 常部署成群組機器人。PAT 一旦填進去，群組裡任何人都能讓 bot 用這張 PAT 讀寫你的行程。prompt injection 也一樣能驅動寫入工具。
  - 所以「預設唯讀」「可限定單一行程」「建立時明確警告」比一般 PAT 更重要。
- **明文存放**：PAT 外洩的機率高於一般 OAuth token，到期與撤銷要容易用。
- **請求量**：一個 bot 每天約 8,640 次 ping，加上 tool call。要嘛 ping 不計入速率限制，要嘛速率限制寬到容得下 ping。

### B. MCP 規範（2026-07-28）

#### B1. 版本與 Streamable HTTP

| 項目 | 規範明文（改寫） | 標籤 | 來源 |
|---|---|---|---|
| 目前版本 | current 是 **2026-07-28**；2025-11-25 以前是「initialize 握手時代」 | 規範要求 | [Versioning](https://modelcontextprotocol.io/specification/versioning) |
| 無狀態 | 移除 `initialize` 握手與協定層 session。每個請求在 `_meta` 帶 `protocolVersion`、`clientCapabilities`（SHOULD 帶 `clientInfo`）；server 不得依賴先前請求建立的狀態 | 規範要求 | [Changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)、[Basic：Statelessness](https://modelcontextprotocol.io/specification/2026-07-28/basic/index) |
| `server/discover` | server **MUST** 實作；client 可先呼叫它選版本 | 規範要求 | [Changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) |
| 端點 | server **MUST** 提供單一支援 POST 的 MCP endpoint；回應可以是單一 JSON 或該請求專屬的 SSE 串流，client 兩種都要支援 | 規範要求 | [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) |
| Origin | server **MUST** 驗證 `Origin`（防 DNS rebinding）；有帶但不合法 **MUST** 回 403。本機執行 SHOULD 只綁 127.0.0.1；SHOULD 對所有連線做認證 | 規範要求 | 同上「Security & Endpoint」 |
| 請求 header | 每個 POST **MUST** 帶 `MCP-Protocol-Version`，且要和 `_meta` 一致（不一致回 400 `HeaderMismatch`）；**MUST** 帶 `Mcp-Method`，`tools/call`、`resources/read`、`prompts/get` 另帶 `Mcp-Name` | 規範要求 | 同上「Request Metadata」 |
| 移除項目 | GET 串流、`Mcp-Session-Id`、`Last-Event-ID` 續傳、`ping`、`logging/setLevel`。只支援新版的 server 對 GET／DELETE 回 405，忽略 `Mcp-Session-Id` | 規範要求 | 同上「Backward Compatibility」；Changelog |
| 舊 HTTP+SSE | Deprecated；新實作 SHOULD NOT 採用 | 規範要求 | 同上；[Deprecated registry](https://modelcontextprotocol.io/specification/2026-07-28/deprecated) |
| 跨請求狀態 | 用 server 自己發的 handle 當一般 tool 參數傳遞 | 規範要求 | Changelog（SEP-2567） |
| 快取欄位 | `tools/list` 等結果必帶 `ttlMs`、`cacheScope`，SHOULD 以固定順序回傳 tools | 規範要求 | Changelog minor 3、5 |

#### B2. Authorization

| 項目 | 規範明文（改寫） | 標籤 | 來源 |
|---|---|---|---|
| 是否必要 | 授權 **OPTIONAL**；HTTP transport 要做時 **SHOULD** 遵循本規範；stdio **SHOULD NOT**，改從環境取得憑證 | 規範要求 | [Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) |
| 角色 | MCP server＝OAuth 2.1 resource server；授權伺服器可以和它同主機或分開 | 規範要求 | 同上 |
| OAuth 2.1 | 授權伺服器 **MUST** 實作 OAuth 2.1，對 confidential 與 public client 都要有安全措施 | 規範要求 | 同上 |
| PRM（RFC 9728） | MCP server **MUST** 實作；client **MUST** 用它找授權伺服器。位置可以是 401 的 `WWW-Authenticate resource_metadata`，或 well-known（`/.well-known/oauth-protected-resource/<mcp 路徑>`，或根目錄） | 規範要求 | [Authorization Server Discovery](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery) |
| AS Metadata | 授權伺服器 **MUST** 提供 RFC 8414 或 OIDC Discovery 至少一種；client 兩種都要支援 | 規範要求 | 同上 |
| Client 註冊 | 三種：CIMD（SHOULD）、預先註冊、DCR（MAY，**2026-07-28 Deprecated**）。client SHOULD 支援靜態 client 憑證（預先註冊） | 規範要求 | [Client Registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration)；Changelog Deprecated 4 |
| PKCE | client **MUST** 用 PKCE，能用 S256 就 **MUST** 用 S256；AS metadata 沒有 `code_challenge_methods_supported` 時 client **MUST** 拒絕繼續 | 規範要求 | [Authorization Security Considerations](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations) |
| Resource Indicators（RFC 8707） | client **MUST** 在授權與換 token 請求都帶 `resource`，值是 MCP server 的 canonical URI（例如 `https://mcp.example.com/mcp`，不帶 fragment，建議不帶結尾 `/`） | 規範要求 | Authorization「Resource Parameter Implementation」 |
| audience 驗證 | server **MUST** 驗證 token 是發給自己的（RFC 8707 §2）；無效或過期 **MUST** 回 401 | 規範要求 | Authorization「Token Handling」 |
| 禁止 passthrough | client **MUST NOT** 送非該 server 授權伺服器發的 token；server **MUST NOT** 接受或轉送其他 token；呼叫上游時要用另一張上游 token | 規範要求 | 同上；Security Considerations「Access Token Privilege Restriction」 |
| token 位置 | 每個請求都 **MUST** 用 `Authorization: Bearer`；**MUST NOT** 放在 query string | 規範要求 | Authorization「Token Requirements」 |
| scope | 401 SHOULD 帶 `scope`；權限不足回 403＋`error="insufficient_scope"`＋所需 scope（一次列齊）；server **MUST** 考慮 scope 階層 | 規範要求 | Authorization「Scope Selection／Scope Challenge」 |
| refresh | public client 的 refresh token 授權伺服器 **MUST** 輪替；server SHOULD NOT 把 `offline_access` 放進 PRM | 規範要求 | Authorization「Refresh Tokens」；Security Considerations |
| `iss`（RFC 9207） | 授權伺服器 SHOULD 帶 `iss`；client **MUST** 驗證有帶的 `iss` | 規範要求 | Changelog minor 7；Authorization「Authorization Response Validation」 |
| 傳輸 | 授權伺服器所有端點 **MUST** 走 HTTPS；redirect URI **MUST** 是 localhost 或 HTTPS，並精確比對 | 規範要求 | Security Considerations |
| API key／PAT | 規格**完全沒提**。依「OPTIONAL＋SHOULD」的結構推論：靜態 PAT 不違反 MUST，但不算符合 MCP Authorization。依規格，標準 MCP client 只會走 OAuth 探索流程，不會知道怎麼拿 PAT | 推論 | 同上 |

#### B3. Security Best Practices 重點

| 主題 | 重點 | 對 Tripline 的意義（【推論】） | 來源 |
|---|---|---|---|
| Confused deputy | 發生在「MCP proxy 用靜態 client ID 接第三方授權伺服器＋允許 DCR＋第三方設同意 cookie」。proxy **MUST** 逐 client 取得同意、保存同意紀錄、驗 `state` | Tripline 自己是資源擁有方，不是代理第三方 API，大致不適用。若之後 MCP 要代呼 Google Maps 等上游，上游憑證不能來自使用者 token | [Security Best Practices](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices) |
| Token passthrough | server **MUST NOT** 接受非明確發給它的 token；風險包括繞過速率限制與稽核、信任邊界混淆 | 決定「PAT 能不能打 REST、web token 能不能打 MCP」時要用 audience 分開 | 同上 |
| State handle hijacking（取代舊版 session hijacking） | 持有 handle 不等於通過認證；handle 要隨機、可過期、在 server 端綁使用者（`<user_id>:<handle>`） | Tripline 的 trip id、entry id 是可猜或可列舉的，每個工具都要重新做權限檢查（現有 `hasPermission` 系列已經這樣做） | 同上 |
| Scope 最小化 | 初始只給低風險讀取，需要時 step-up；server 要能接受縮小範圍的 token | 支持「預設唯讀、寫入另外勾選」 | 同上 |
| SSRF | 對伺服器端 MCP client 的要求（擋私有 IP 等） | MuseBot 是伺服器端 client；與 Tripline 這個 server 無關 | 同上 |

### C. Cloudflare Worker 上實作 MCP server（只用官方文件與原始碼）

| 主題 | 官方說法（改寫） | 來源 |
|---|---|---|
| SDK v2 分包 | server 用 `@modelcontextprotocol/server`；Hono 轉接 `@modelcontextprotocol/hono`；v1 的授權伺服器 helper（`mcpAuthRouter` 等）凍結在 `server-legacy`，新專案建議用獨立的 identity provider | typescript-sdk `docs/serving/authorization.md` |
| Workers 部署 | `createMcpHandler(factory)` 回傳 `{ fetch }`，`export default` 即可部署到 Workers；factory 每個請求跑一次，給出新的 `McpServer` | `docs/serving/web-standard.md` |
| Hono 整合 | `createMcpHonoApp()`（內建 JSON 解析與 Host／Origin 驗證）。也可以在既有 Hono app 上 `app.all('/mcp', (c) => handler.fetch(c.req.raw, { authInfo, parsedBody }))` | `docs/serving/hono.md`；`packages/middleware/hono/README.md` |
| DNS rebinding | bare handler 不做 Host／Origin 驗證，要自己掛 `hostHeaderValidationResponse`／`originValidationResponse`；沒帶 Origin 的請求一律放行（非瀏覽器 client 不受影響） | `docs/serving/web-standard.md` |
| 驗 token | `requireBearerAuth({ verifier, requiredScopes, expectedResource })`：缺或壞 token 回 401 `invalid_token`，scope 不足回 403；`expiresAt` 沒填也回 401（**PAT 若永不過期要特別處理**）。`verifyAccessToken` 自己寫，JWT、RFC 7662、查表都可以 | `docs/serving/authorization.md` |
| PRM | `oauthMetadataResponse(request, { oauthMetadata, resourceServerUrl })` 回應 RFC 9728 與 AS metadata 鏡像 | 同上 |
| 逐工具 scope | 註冊時用 `scopeChallenge: requireScopes('x')`，自動回 403 `insufficient_scope` | 同上 |
| 讀呼叫者 | tool handler 用 `ctx.http.authInfo`；factory 也拿得到，可以依呼叫者決定註冊哪些工具 | 同上 |
| 協定時代 | 同一個 handler 預設 `legacy: 'stateless'`，也服務 2025 時代的 client；`legacy: 'reject'` 只服務 2026-07-28 | `docs/serving/legacy-clients.md`、`docs/protocol-versions.md` |
| Cloudflare agents | `agents/mcp/server` 的 `createMcpHandler` 同樣無狀態，沒有 Durable Object 或 session；要 OAuth 就外包一層 `OAuthProvider`；`McpAgent` 已 deprecated | cloudflare/agents `docs/agents/mcp-servers.md` |
| workers-oauth-provider 架構 | 建議授權伺服器與資源伺服器分成兩個 Worker、用 Service Binding 驗 token；也支援單一 Worker 的 `OAuthProvider`。需要 KV `OAUTH_KV`；啟用 CIMD 要 `global_fetch_strictly_public` 旗標 | workers-oauth-provider `README.md` |
| 雜湊儲存 | token、code、client secret 只存 SHA-256；`props` 加密 | 同上 `storage-schema.md:255-256` |
| audience | 每個 grant 和 token 只綁一個 resource；token 的 audience 只含該 resource | 同上 `docs/authorization-server.md:154-165` |
| 外部 token／PAT | `resolveExternalToken`（或分離架構的自訂 `validateToken`）可以接受 API key／PAT，但文件明講這「不是正常的 MCP 授權流程」；若把同一把 key 轉給上游，就是 token passthrough | 同上 `docs/advanced-configuration.md:302-318`、`docs/resource-servers.md:141-176` |
| grant 類型 | 文件與 `src/` 找不到 client_credentials 的實作（`grant_types_supported` 由程式組出，測試只驗 authorization_code、refresh_token、jwt-bearer）。【推論】不支援，所以 MuseBot 的 OAuth 欄位接不上它 | 同上 `src/oauth-provider.ts:3200`；grep 結果 |

### D. MuseBot 同名候選（GitHub 搜尋 `MuseBot`，2026-12-11）

| repo | 說明 | 判定 |
|---|---|---|
| `yincongcyincong/MuseBot` | LLM Agent，支援 Telegram／Discord／Slack／飛書／釘釘／企業微信／QQ／微信，1,848 stars | **就是它**（唯一的 LLM＋MCP 專案） |
| `cyber-sushi/musebot`、`MuseMusicBot/MuseBot`、`jgall/MuseBot` | 音樂播放 bot | 不相關 |
| `xcjs/musebot` | ComfyUI＋LLM 的 Discord bot | 不是 MCP client（未深入查證） |
| `musescore/MuseBot`、`jthistle/MuseBot` | MuseScore Telegram bot | 不相關 |
| `musebots/Musebots` | 生成音樂框架 | 不相關 |
| 其餘（`obentnet`、`nebucoders`、`ai-xinshijie`…） | 小專案或空專案 | 不相關 |

### E. PAT 設計參考

| 主題 | 一手內容（改寫） | 來源 |
|---|---|---|
| 不存明文 | 授權伺服器不應明文存憑證，典型做法是存雜湊或加密；低熵憑證（例如密碼）再加 salt | [RFC 6819 §5.1.4.1.3](https://www.rfc-editor.org/rfc/rfc6819#section-5.1.4.1.3) |
| 短效、限 audience、不放 URL、TLS | token server SHOULD 發短效 bearer token（1 小時以內，尤其在容易外洩的環境）、SHOULD 限定 audience；SHOULD NOT 放在 URL；client MUST 走 TLS 並驗憑證鏈 | [RFC 6750 §5.3](https://www.rfc-editor.org/rfc/rfc6750#section-5.3) |
| 權限最小化 | access token 權限 SHOULD 限到最小；SHOULD 限 audience，resource server 不是預期對象時 MUST 拒絕；SHOULD 限到特定資源與動作 | [RFC 9700 §2.3](https://www.rfc-editor.org/rfc/rfc9700#section-2.3) |
| sender-constrained | SHOULD 用 DPoP 或 mTLS 防止外洩的 token 被濫用 | [RFC 9700 §2.2.1](https://www.rfc-editor.org/rfc/rfc9700#section-2.2.1) |
| 撤銷 | revocation 端點以 `token`（＋`token_type_hint`）撤銷 | [RFC 7009 §2.1](https://www.rfc-editor.org/rfc/rfc7009#section-2.1) |
| introspection | 資源伺服器可以查詢 token 是否 active、scope、到期 | [RFC 7662](https://www.rfc-editor.org/rfc/rfc7662) |
| GitHub fine-grained PAT | 一張 token 只能存取一個 resource owner；可選「Only select repositories」；權限逐項設 read／write／admin；到期預設 30 天、可選 1–366 天或 none（組織可設上限）；每人上限 50 張；一年沒用自動移除；使用者失去存取權時 token 失效 | [Managing your personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) |
| 前綴 | GitHub 用前綴標示 token 類型（`ghp_`、`github_pat_`、`gho_`…） | [About authentication to GitHub](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-authentication-to-github) |
| secret scanning | 夥伴計畫建議「唯一前綴＋高熵隨機字串＋32 位元 checksum」，並提供接收外洩通報的端點；收到通報的 secret 應視為已外洩 | [Secret scanning partner program](https://docs.github.com/en/code-security/secret-scanning/secret-scanning-partnership-program/secret-scanning-partner-program) |

### F. 對照現有程式碼（全部是【推論】）

#### F1. 現況盤點

- **Tripline 已經是 OAuth 授權伺服器**（ADR-0002）。
  - 端點有 `/api/oauth/authorize`、`/api/oauth/token`（authorization_code＋PKCE、refresh_token 輪替＋reuse 偵測、client_credentials；可選 DPoP 綁定）、`/api/oauth/revoke`（RFC 7009）、OIDC discovery 與 JWKS。
  - 來源：`src/routes/token.ts:1-3`、`113-114`、`188-209`；`src/routes/handlers/oauth/revoke.ts:2`；`src/routes/handlers/oauth/.well-known/openid-configuration.ts:55-70`。
- **Discovery 與實際能力不一致**：discovery 文件的 `grant_types_supported` 只列 authorization_code 和 refresh_token（不含 client_credentials），`scopes_supported` 不含 `trips:read`／`trips:write`，也沒有 `registration_endpoint`。
- **token 生命週期**：
  - 使用者 access token 15 分鐘、service token 1 小時、refresh 30 天（`src/lib/token-lifecycle.ts:11-14`）。
  - 受限 token（`mint-restricted`、`downscope`）2 小時、`scopes: []`、帶 `restrict_trip`（`mint-restricted.ts:36-37`、`161-172`；`downscope.ts:33`）。
- **驗證管線**：
  - `bearerAuth` 只接受 `oauth_models` 裡 `name='AccessToken' AND id=<原始 token>` 的列，順便 join 使用者狀態與 `client_apps.first_party`。
  - `user_id=null` 的是 service token。
  - 綁 DPoP 的 token 不能降級成 Bearer。
  - 來源：`src/auth.ts:44-91`、`93-135`。
- **權限三分法**（`src/lib/permissions.ts:120-130`）：
  - `scopes === undefined` 視為第一方 session，全部放行。
  - 有 `restrictTrip` 全部放行。
  - 第一方 client（`tripline-tp-request`）全部放行。
  - 其餘要有 `trips:read`／`trips:write`，而 write 隱含 read。
  - 行程層的 chokepoint 另外檢查 `restrictTrip` 相符與 `trip_permissions` 角色，viewer 不能寫（`152`、`212-229`）。
- **擁有者層級操作**：受限 token 一律禁止（`assertNotTripRestricted`，`permissions.ts:27-31`）。
- **第三方自助註冊**：`/api/dev/apps` 新 app 預設 `pending_review`、要 ops 核可，可選 scope 只有 `openid profile email offline_access`（`src/routes/handlers/dev/apps.ts:1-20`、`82`）。使用者端在 `/api/account/connected-apps` 列出並撤銷已同意的 app。
- **CORS**：帶 `Origin` 但不在白名單一律 403，沒帶 `Origin` 就放行（`src/middleware.ts:45-70`）。這和 MCP「Origin 不合法回 403」的要求一致。
- **稽核與限流**：
  - `auth_audit_log`（`token_issue`、`token_revoke` 等，保存 30 天，`migrations/0036`；`src/lib/auth-audit.ts`）。
  - 行程 CRUD 用 `audit_log`（`src/lib/audit.ts`）。
  - D1 滑動視窗限流 `rate_limit_buckets`（`src/lib/rate-limit.ts`、`migrations/0035`）。
- **雜湊工具**：`sha256Base64Url`，已用在 ticket 等一次性憑證（`src/lib/crypto.ts:26-29`）。
- **既有 MCP server**：trip-planner-agent `scripts/tp-request-mcp-server.js` 是手寫的 stdio MCP server（協定 `2024-11-05`），共 15 個工具：
  - 讀取：`listRequests`、`getTrip`、`getDay`、`poiSearch`。
  - 寫入：`patchPoi`、`enrichPoi`、`addEntry`、`patchEntry`、`addAlternate`、`swapMaster`、`setEntryPoi`、`deleteAlternate`、`reorderAlternates`、`recomputeTravel`、`updateRequest`。
  - tripId 固定注入、不給 LLM 指定，host 寫死。這套工具清單與安全性質可以直接當公開 MCP 工具設計的起點。
  - 這和 api 的 `COMPANION_ALLOWED` 白名單對應（`src/middleware/companion-scope.ts:15-27`）。
- **部署條件**（`wrangler.toml`）：
  - api 在 `workers.dev`，沒有自訂網域，因此沒有 WAF（ADR-0011）。
  - 註解寫「Workers Free 每帳號最多 5 個 Cron Trigger」，推測是 Free 方案：每個請求 CPU 10 ms、每天 10 萬請求（[Workers limits](https://developers.cloudflare.com/workers/platform/limits/)）。

#### F2. 可重用

| 元件 | 怎麼重用 |
|---|---|
| `bearerAuth`／`AuthData` | 加一條 PAT 分支：依前綴辨識 → 雜湊查表 → 產出同形狀的 `AuthData`（`userId`、`scopes`、`clientId`、`restrictTrip`），下游權限函式不用改 |
| `restrict_trip`＋chokepoint | 「限定某行程」的 PAT 直接沿用，但要先修 F3 的第 1 點 |
| `trips:read`／`trips:write` | PAT 的 scope 直接用同一組字串；可能要加 `trips:create`、`favorites:read` 之類，見決策 D3 |
| `assertNotTripRestricted` | PAT 禁止擁有者層級操作（邀請、刪行程）時沿用 |
| CORS middleware | 已滿足 MCP 的 Origin 要求，MCP route 掛在同一個 app 下自動套用 |
| `auth_audit_log` | 新增事件類型：`pat_create`、`pat_revoke`、`pat_use`（或併入 `token_issue`／`token_revoke`） |
| `rate_limit_buckets` | 每張 PAT 或每位使用者限流 |
| `sha256Base64Url`、`generateOpaqueToken` | 產生 PAT 並只存雜湊 |
| `/api/oauth/revoke` | 讓第三方工具能自行撤銷（RFC 7009） |
| agent 的 15 個工具定義 | 當公開 MCP 工具的規格起點（名稱、參數、companion 寫入白名單） |
| 官方 SDK `createMcpHandler`＋`requireBearerAuth` | `verifyAccessToken` 內呼叫同一個 PAT 解析函式 |

#### F3. 會衝突或要小心的地方

1. **`restrictTrip` 會繞過 scope**：`hasTripScope` 看到 `restrictTrip` 就回 true（`permissions.ts:123`）。
   - 「只能讀某一個行程的 PAT」若只設 `restrict_trip`，寫入 chokepoint（`hasWritePermission` → `hasTripScope(auth, 'trips:write')`）會放行。
   - 要嘛 PAT 不走這個捷徑（例如 `AuthData` 加 `tokenKind: 'pat'`，PAT 一律檢查 scope），要嘛改寫三分法。
2. **`scopes === undefined` 等於完整授權**：PAT 的 `AuthData` 一定要帶陣列。空陣列在第三方路徑會 fail-closed，這是對的。
3. **明文 token 主鍵**：`oauth_models` 用原始 token 當 `id`（`src/auth.ts:52-56`；`oauth-d1-adapter.ts:49`），和 RFC 6819、workers-oauth-provider 的「只存雜湊」相反。
   - PAT 應該另開表（例如 `personal_access_tokens`：`id`、`user_id`、`name`、`token_hash` UNIQUE、`prefix`／末四碼、`scopes`、`restrict_trip`、`expires_at`、`last_used_at`、`revoked_at`、`created_at`），不要塞進 `oauth_models`。
   - 現有 access token 的明文問題可以另案處理（決策 D17）。
4. **client_credentials 的身分語意**：現在發的是 `user_id=null` 的 service token，`hasPermission`／`hasWritePermission` 對它一律回 false。
   - 要讓 MuseBot 的 `oauth` 欄位可用，得新增「個人 confidential client」：client_credentials 換到的 token 綁 `owner_user_id`。
   - 這會改變 client_credentials 的既有語意（ops 腳本依賴 service token），風險不小。
5. **第一方豁免**：PAT 的 `clientId` 絕不能等於 `tripline-tp-request`（`first-party.ts:13-22`），否則 `hasTripScope` 全部放行。建議 PAT 用固定的虛擬 clientId（例如 `pat:<id>`），且 `client_apps` 沒有對應列。
6. **`legacyGates` 只掛 `/api/*`**（`src/app.ts:31`）：MCP endpoint 若放在 `/mcp`，就沒有 api_logs、body 編碼檢查。若 MCP 工具在程式內部再呼叫 REST（`app.request`），內部請求會走到 `/api/*`，但要注意不要讓 `X-Request-Scope: companion` 被外部帶進來。
7. **DPoP**：MuseBot 的靜態 header 做不到 DPoP。PAT 只能是 Bearer，也不能放進 `DPOP_REQUIRED_CLIENTS`。RFC 9700 的 sender-constrained SHOULD 因此做不到，只能用短效、範圍限縮、撤銷來補。
8. **audience 混用**：同一個 Worker 的 `/api/*` 與 `/mcp` 若都接受 PAT 與 web token，就違背 MCP「只接受發給自己的 token」與 token passthrough 的精神。要決定 PAT 能用在哪些路由（決策 D2）。
9. **OpenAPI 與 web 契約**：PAT 管理端點（例如 `/api/account/tokens`）要進 OpenAPI，並依 `docs/api-contract.md` 同步到 web 的 `contracts/openapi.json`。`/mcp` 是 JSON-RPC，不適合放進 OpenAPI，要決定是否另寫文件。
10. **AI 資料同意（ADR-0012）**：MuseBot 會把 Tripline 行程送給它自己的 LLM 供應商。ADR-0012 的「讀取類不管制」原本是針對自家 AI。第三方 AI 讀共享行程（owner 是別人）時，算不算「交給外部處理方」，要 owner 拍板（決策 D4）。
11. **CPU 與配額**：每個請求建立 `McpServer`＋zod schema，在 Free 方案 10 ms CPU 下能不能過，沒有實測證據，要先量。MuseBot 每 10 秒 ping 也會吃每天 10 萬請求的配額。

#### F4. 新增 PAT（＋MCP）要動的地方（最小集合）

- `migrations/01xx_personal_access_tokens.sql`：新表＋索引（`user_id`、`token_hash`）。
- `src/auth.ts`：`parseAuthorization` 之後依前綴分流到 PAT 解析（雜湊查詢、到期與撤銷檢查、更新 `last_used_at`），產出 `AuthData`。
- `src/types.ts`：`AuthData` 加 `tokenKind` 或 `patId`。
- `src/lib/permissions.ts`：`hasTripScope` 對 PAT 不套 `restrictTrip` 豁免。
- 新路由群組（例如 `src/routes/groups/account-tokens.ts`）：建立（只回一次明文）、列出（只顯示前綴或末四碼、scope、到期、最後使用）、撤銷。限 `requireAccountUser`，也就是第一方 session，PAT 不能管理 PAT。
- `src/lib/auth-audit.ts` 與 `migrations/0036` 的事件類型；`src/lib/rate-limit.ts` 的設定。
- MCP：`@modelcontextprotocol/server`＋`@modelcontextprotocol/hono`，在 `src/app.ts` 註冊 `/mcp`（或 `/api/mcp`）。工具實作在新目錄（例如 `src/mcp/`）。
- `src/openapi-docs.ts`／schemas：管理端點的契約。
- web（trip-planner）：帳號設定新增「存取權杖」頁、契約同步、文案（含 MuseBot 共用身分的警告）。
- 要做 OAuth 時才需要（決策 D16）：PRM well-known、AS metadata 補欄位（scopes、`iss`、CIMD）、token endpoint 支援 `resource` 與 audience、consent 畫面加行程 scope。

## 待 owner 拍板的決策清單

每題都可以直接回答；「我的推薦」是【推論】。

| # | 決策 | 選項與取捨 | 來源 | 我的推薦 |
|---|---|---|---|---|
| D1 | **授權模式** | **A 只做 PAT**（MuseBot `headers` 就能用；不符合 MCP Authorization 的 SHOULD，標準 MCP client 不會自動拿到 PAT）。**B 先做 PAT，資料模型預留 OAuth**（之後補 PRM＋授權碼流程，給 Claude 等標準 client）。**C 個人 confidential client＋client_credentials**（MuseBot `oauth` 欄位能用、access token 1 小時；但 client_secret 本質還是長效 PAT，又要改 client_credentials 的既有語意）。**D 只做完整 OAuth**（最合規，但 MuseBot 接不上） | B1、B2、A1；F3-4 | B |
| D2 | **PAT 能用在哪些路由** | 只限 MCP endpoint（audience 單純，符合 passthrough 精神）／也能打 REST `/api/*`（給腳本用，攻擊面變大）。另外，web／mobile 的 access token 能不能打 MCP | B2「禁止 passthrough」；B3；F3-8 | 只限 MCP；web token 不能打 MCP |
| D3 | **權限粒度** | 讀取或讀寫；全部行程、指定單一行程或指定多個行程；收藏（跨行程）要不要開；擁有者層級操作（建立或刪除行程、邀請成員、分享設定）要不要開；viewer 角色的行程是否可讀 | RFC 9700 §2.3；GitHub fine-grained PAT；F2、F3-1 | 預設唯讀；可選單一或多個行程；擁有者層級一律禁止 |
| D4 | **共享行程與 AI 資料同意** | PAT 能不能讀「別人擁有、我是成員」的行程；第三方 AI 讀取算不算 ADR-0012 的「交給外部處理方」；要不要求建立 PAT 的人與行程 owner 已同意 | ADR-0012；F3-10 | 要 owner 決定；保守做法是只開自己擁有的行程，或要求 owner 同意 |
| D5 | **到期策略** | 必填或可選；預設天數（GitHub 是 30 天）；上限（90／366 天）；允許永不過期嗎（SDK 的 `requireBearerAuth` 遇到沒有 `expiresAt` 會回 401）；閒置自動失效（GitHub 是一年） | RFC 6750 §5.3；GitHub 文件；C 節 | 必填，預設 30 天、上限 90 天，閒置 90 天自動失效 |
| D6 | **權杖格式** | 前綴字串（例如 `tripline_pat_`）；長度（≥32 bytes 隨機）；要不要 checksum；是否申請 GitHub secret scanning 夥伴計畫 | GitHub 前綴與 secret scanning 文件；RFC 6819 | 固定前綴＋32 bytes＋checksum；只存 SHA-256；先不申請夥伴計畫 |
| D7 | **管理介面** | 每人張數上限（GitHub 是 50）；名稱必填；顯示最後使用時間與來源；放在帳號設定哪一頁（和「已連結的應用」合併或分開）；明文只顯示一次 | GitHub 文件；F1 connected-apps | 上限 10 張；獨立「存取權杖」頁；只顯示一次 |
| D8 | **MCP 要暴露哪些 tools／resources** | 起始集合要哪些（讀取：我的行程列表、行程、某天、POI 搜尋；寫入：對照 agent 的 11 個寫入工具）；要不要用 resources（例如 `tripline://trips/{id}`）；要不要 prompts；刪除類工具一律不給嗎 | F1 agent 工具清單；B3 scope 最小化 | 第一版只給讀取工具＋少量寫入（新增或修改行程項目）；不給刪除與擁有者層級工具 |
| D9 | **協定版本與舊 client** | 只服務 2026-07-28（`legacy: 'reject'`）或同時服務 2025 時代（預設 `stateless`）；舊 HTTP+SSE 要不要支援 | B1；C 節；A1（MuseBot 用 Go SDK v1.8.0，兩種都會） | 預設 `stateless`；不支援舊 SSE |
| D10 | **MCP 放哪裡** | trip-planner-api 內的路由（直接重用 `bearerAuth`／權限與 D1；共享 CPU 與配額）／獨立 Worker＋Service Binding（故障隔離、bundle 分開；但認證與權限邏輯要跨 Worker 共用或改成 RPC） | C 節 workers-oauth-provider 分離架構；F1 部署條件 | 先放 api 內，量過 CPU 再說 |
| D11 | **端點路徑與 resource URI** | `/mcp` 或 `/api/mcp`（影響 api_logs 與 `legacyGates`）；要不要等自訂網域再公開（URL 會變成 MCP 的 canonical resource，改網域時第三方設定全部要改） | B2 canonical URI；F3-6；ADR-0011（沒有自訂網域與 WAF） | 要 owner 決定是否先買網域；路徑用 `/mcp` 並補上 log |
| D12 | **工具怎麼實作** | 工具內部用 `app.request` 打既有 REST（所有權限與驗證自動沿用，多一層序列化）／直接呼叫 lib 函式（快，但容易漏掉 handler 裡的檢查） | F2、F3-6 | 內部打 REST |
| D13 | **速率限制** | 以 PAT、使用者或 IP 為單位；每分鐘多少次；ping／`server/discover` 是否計入；超過時回 429 加 `Retry-After`；Free 方案每天 10 萬請求的總配額怎麼分 | F1；A3 | 每張 PAT 每分鐘 60 次 tool call，ping 不計 |
| D14 | **稽核** | 記不記每次 tool call（tool 名稱、行程、結果）；寫入的 `audit_log.changedBy` 標成 `pat:<id>`；保存期限沿用 30 天嗎；使用者看得到自己的 PAT 使用紀錄嗎 | `migrations/0036`；B3 scope 最小化（記錄 elevation） | 記建立、撤銷、每次寫入，`changedBy` 標 PAT |
| D15 | **401 與 MCP 探索** | 只有 PAT 時，401 的 `WWW-Authenticate` 要不要放 `resource_metadata`（沒有 OAuth 卻提供 PRM，標準 client 會嘗試 OAuth 然後失敗）；文件要不要明說「非 MCP 標準授權」 | B2；workers-oauth-provider 對 PAT 的警語 | 第一版不提供 PRM；文件明說只接受 PAT |
| D16 | **若做 OAuth：自建還是導入** | 延伸現有 D1 OAuth server（補 PRM、`resource`／audience、CIMD、`iss`、行程 scope 的同意畫面）／導入 workers-oauth-provider（現成合規，但 KV 與 D1 兩套 client 註冊重疊、沒有 client_credentials）；DCR 要不要做（已 Deprecated） | B2；C 節；F1 | 延伸自建；只做 CIMD＋預先註冊，不做 DCR |
| D17 | **既有 access token 明文存放** | 只有 PAT 存雜湊（不一致但範圍小）／順便把 `oauth_models` 的 AccessToken／RefreshToken 改成雜湊鍵（要 migration 與所有查詢一起改） | RFC 6819；F3-3 | PAT 先存雜湊；既有 token 另開票 |
| D18 | **連動失效** | 變更密碼、刪除帳號、被停權、失去行程權限（被移出成員）時，PAT 要不要自動失效或縮限 | GitHub「失去存取權時 token 失效」；`src/auth.ts:88-89`（停權者 fail-closed） | 停權與刪帳號一律失效；改密碼時讓使用者選；權限依即時的 `trip_permissions`（現有 chokepoint 已是即時查詢） |
| D19 | **MuseBot 共用身分的告知** | 建立畫面要不要警告「填進群組 bot 等於讓群組成員使用你的權限」；要不要提供「僅供單一聊天」的選項（Tripline 這端做不到，只能告知） | A1 `mcpClients` 共用；A3 | 要警告，並預設唯讀 |
| D20 | **要不要提供 stdio 版** | 發布 npm 套件（stdio MCP server，從 env 讀 PAT），給 Claude Desktop 或不支援遠端的工具；多一個要維護的發行物 | B2（stdio 從環境取得憑證）；A2 | 第一版不做 |

## 查不到或不確定的地方

- **Workers 方案**：只從 `wrangler.toml` 註解推測是 Free，沒有查帳號設定。若是 Paid，CPU 與配額的顧慮大部分消失。
- **CPU 實測**：沒有實測 SDK v2 `createMcpHandler` 在 Workers 上每個請求的 CPU 時間。
- **workers-oauth-provider 不支援 client_credentials**：結論來自 README、docs 與 `src/` 的 grep，沒有逐行讀完 `src/oauth-provider.ts`（3,000 行以上）。
- **MuseBot 的 OAuth 實際行為**：Go SDK v1.8.0 的 `StreamableClientTransport` 收到 401 時怎麼呼叫 `OAuthHandler.Authorize` 再重試，我只讀了 MuseBot 這端的程式，沒有逐行追 SDK。
- **MuseBot 的 GET 探測**：探測時不帶設定的 header。若 Tripline 對未認證的 GET 回 401 或 405，MuseBot 應該會判定成 Streamable HTTP（非 SSE 就當 HTTP），但沒有實機驗證。
- **`xcjs/musebot`** 只看了描述，沒查它是否有 MCP。
- **GitHub fine-grained PAT 的「只顯示一次」與「最後使用時間」**：抓到的 GitHub 文件沒有明寫，表格沒有列為 GitHub 的事實。
- **MCP Authorization Extensions**（例如 Enterprise-Managed Authorization）只看到存在，沒有深入讀。

## 來源清單

**MuseBot**
- 原始碼（commit `46663c7`）：https://github.com/yincongcyincong/MuseBot/tree/46663c720e6f2679024f5c982474ebeb62f320fe
  - `mcpclient/param/param.go`、`mcpclient/client.go`、`mcpclient/oauth.go`、`robot/config_command.go`、`conf/tools_conf.go`、`http/conf.go`、`go.mod`、`static/doc/functioncall.md`、`README.md`、`ARCHITECTURE.md`
- MCP Go SDK v1.8.0 `mcp/client.go`：https://github.com/modelcontextprotocol/go-sdk/blob/v1.8.0/mcp/client.go

**MCP 規格（2026-07-28）**
- Versioning：https://modelcontextprotocol.io/specification/versioning
- Key Changes：https://modelcontextprotocol.io/specification/2026-07-28/changelog
- Basic（Statelessness）：https://modelcontextprotocol.io/specification/2026-07-28/basic/index
- Streamable HTTP：https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- stdio：https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio
- Authorization：https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
- Authorization Server Discovery：https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery
- Client Registration：https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration
- Authorization Security Considerations：https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations
- Security Best Practices：https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices
- Deprecated registry：https://modelcontextprotocol.io/specification/2026-07-28/deprecated

**SDK 與 Cloudflare**
- MCP TypeScript SDK（commit `afbf9de`）：https://github.com/modelcontextprotocol/typescript-sdk
  - `docs/serving/web-standard.md`、`docs/serving/hono.md`、`docs/serving/authorization.md`、`docs/serving/legacy-clients.md`、`docs/protocol-versions.md`、`packages/middleware/hono/README.md`
- workers-oauth-provider（commit `f6ce02e`）：https://github.com/cloudflare/workers-oauth-provider
  - `README.md`、`docs/resource-servers.md`、`docs/authorization-server.md`、`docs/advanced-configuration.md`、`storage-schema.md`
- Cloudflare agents（commit `680e16e`）：https://github.com/cloudflare/agents，`docs/agents/mcp-servers.md`
- Workers limits：https://developers.cloudflare.com/workers/platform/limits/

**RFC**
- RFC 6750 Bearer Token Usage：https://www.rfc-editor.org/rfc/rfc6750
- RFC 6819 OAuth 2.0 Threat Model：https://www.rfc-editor.org/rfc/rfc6819
- RFC 7009 Token Revocation：https://www.rfc-editor.org/rfc/rfc7009
- RFC 7662 Token Introspection：https://www.rfc-editor.org/rfc/rfc7662
- RFC 8707 Resource Indicators：https://www.rfc-editor.org/rfc/rfc8707
- RFC 9449 DPoP：https://www.rfc-editor.org/rfc/rfc9449
- RFC 9700 OAuth 2.0 Security BCP：https://www.rfc-editor.org/rfc/rfc9700
- RFC 9728 Protected Resource Metadata：https://www.rfc-editor.org/rfc/rfc9728

**GitHub 文件**
- Managing your personal access tokens：https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
- About authentication to GitHub（token 前綴）：https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-authentication-to-github
- Secret scanning partner program：https://docs.github.com/en/code-security/secret-scanning/secret-scanning-partnership-program/secret-scanning-partner-program

**本專案**
- trip-planner-api（`78d4c9b`）：
  - 認證與權限：`src/auth.ts`、`src/middleware.ts`、`src/middleware/companion-scope.ts`、`src/middleware/legacy-gates.ts`、`src/lib/permissions.ts`、`src/lib/first-party.ts`、`src/lib/mobile-oauth.ts`
  - 密碼學、token、稽核、限流：`src/lib/crypto.ts`、`src/lib/hkdf.ts`、`src/lib/jwt.ts`、`src/lib/dpop.ts`、`src/lib/oauth-d1-adapter.ts`、`src/lib/token-lifecycle.ts`、`src/lib/audit.ts`、`src/lib/auth-audit.ts`、`src/lib/rate-limit.ts`
  - 路由與文件：`src/routes/token.ts`、`src/routes/handlers/oauth/mint-restricted.ts`、`src/routes/handlers/oauth/downscope.ts`、`src/routes/handlers/oauth/revoke.ts`、`src/routes/handlers/oauth/.well-known/openid-configuration.ts`、`src/routes/handlers/dev/apps.ts`、`src/routes/handlers/account/connected-apps.ts`、`src/app.ts`、`src/openapi-docs.ts`
  - 設定與 migration：`wrangler.toml`、`migrations/0034_client_apps.sql`、`migrations/0035_rate_limit_buckets.sql`、`migrations/0036_auth_audit_log.sql`、`migrations/0102_client_apps_trip_scopes.sql`
- trip-planner-agent（`02c25be`）：`scripts/tp-request-mcp-server.js`
- trip-planner：`docs/adr/0002-self-hosted-v2-oauth.md`、`docs/adr/0010-mobile-oauth-public-client-callback-contract.md`、`docs/adr/0011-split-web-api-agent-and-bearer-token.md`、`docs/adr/0012-ai-data-consent-requester-and-owner.md`、`docs/api-contract.md`
