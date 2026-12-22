# API 契約（contracts/openapi.json）

## 單一事實來源

**以 api repo（trip-planner-api）的匯出為準**；`contracts/openapi.json` 是它的逐字複本，web 端不手改。
契約要變，先改 api（schema 與契約測試），合併後再同步到這裡。

## 同步步驟

1. 在 api repo 取得匯出：`createApp().request('/openapi.json')` 的 JSON（或部署環境的 `GET /openapi.json`），
   以 `JSON.stringify(doc, null, 2) + '\n'` 寫成檔案。
2. 覆蓋 `contracts/openapi.json`，執行 `npm run gen:api` 重新產生 `src/api/schema.d.ts`（勿手改）。
3. `npm run typecheck`、`npm run lint`、`npm test`；型別更新若讓前端呼叫端報錯，先處理再提交。
4. 與 api 比對：`node scripts/gen-api.mjs --against <匯出檔或 URL>`。

## 檢查分工

- `npm run check:api-contract`（CI）：只保證 `schema.d.ts` 與 `contracts/openapi.json` 一致；CI 沒有 api repo，擋不到「契約檔本身落後 api」。
- `--against`（手動，發版前或 api 契約變動後跑）：保證契約檔與 api 匯出一致。

## 為何不是「各自維護」

兩邊各改會再次漂移（本檔曾落後 api 上千行）；api 的契約測試會驗證實際回應符合匯出的 schema，所以它才是會被執行驗證的那一份。

## web 呼叫守衛（`tests/unit/web-api-contract.test.ts`）

掃 `src` 內所有 `apiFetch`／`apiFetchRaw` 呼叫，驗證路徑＋method 都在 `contracts/openapi.json`，且行內 `JSON.stringify({...})` 的 body 涵蓋契約 requestBody 的必填欄位。api 改名／移除端點或新增必填欄位，同步契約檔後這支測試會指出 web 哪個檔案還在用舊的。

- 涵蓋不到：變數組成的路徑、非行內的 body、回應欄位、query 參數。
- `KNOWN_GAPS` 是有理由的已知落差（目前是空的；舊入口已於 2026-11-09 刪除，原本唯一的一筆「旗標關閉時的舊入口帳密登入」隨之消失）；每筆都有「仍是落差」的反向檢查，過期會轉紅。
- 更新快照：照上面「同步步驟」覆蓋 `contracts/openapi.json`；測試失敗代表 web 與新契約漂移，修 web 呼叫端，不要弱化測試。

## 目前快照

`contracts/openapi.json` 取自 trip-planner-api 分支 `feat/bot-flow-simplify`（60297fd）本機 `createApp().request('/openapi.json')` 的匯出（2026-12-14，108 條路徑（#1846、#1848 局部同步後 111 條，#1850 後 114 條）；已連結應用不列出、不能撤銷 Tripline 自家 first_party client，trip-planner-api#144；含 `/api/places/resolve` 的 `mode` 參數，#1809；重算交通時間的 `from`／`nextFrom` 續算，#1811；`/api/poi-search` 需登入、不回評分、每人每日上限 429，trip-planner-api#141；交通段 POST／PATCH 的 503 `MapsUnavailableError`、額度錯誤選填 `nextFrom`）；部署後要再對 production `GET https://trip-planner-api-production.lean-lean.workers.dev/openapi.json` 用 `--against` 比對一次。從 production 更新的指令：`curl -sS <上述網址> -o /tmp/o.json && node -e "const fs=require('fs');fs.writeFileSync('contracts/openapi.json',JSON.stringify(JSON.parse(fs.readFileSync('/tmp/o.json','utf8')),null,2)+'\\n')" && npm run gen:api`，再跑 `npm run check:api-contract` 與測試。

**局部同步（例外，#1782）**：`components.schemas.Account_ChangePasswordBody` 取自 trip-planner-api 分支 `feat/third-party-mcp`（4edd44a）的匯出，只替換這一個 schema（新增選填 `revoke_access_tokens`）。同一份匯出還有尚未上線的 `/api/account/access-tokens*` 端點，整份覆蓋會一起帶進來，所以這次沒有整份同步；在那些端點上線、恢復整份同步之前，`--against` 會顯示這些已知差異。

**局部同步（例外，#1776）**：`components.schemas.Account_ConnectedApp` 取自 trip-planner-api 分支 `feat/third-party-mcp`（94aafe2）的匯出，只替換這一個 schema（新增必填 `kind: 'oauth' | 'mcp_oauth'` 與選填 `trip_range`）。理由與上一段相同，`--against` 的已知差異也一樣。

**局部同步（例外，#1769）**：`/api/account/access-tokens`（GET、POST）、`/api/account/access-tokens/{id}`（DELETE）兩條路徑，以及它們引用的 `Account_TripRange`、`Account_AccessTokenCreateBody`、`Account_AccessToken`、`Account_AccessTokenCreated`、`Account_AccessTokenList`、`Account_AccessTokenRevoked` 取自 trip-planner-api 分支 `feat/third-party-mcp`（94aafe2）的匯出，逐字複製、依匯出的順序插入，其餘不動（`ApiError` 原本就一致）。web 的存取權杖頁要用這些端點，但同一份匯出的其他尚未上線差異不跟著帶進來；`--against` 對這幾項不再顯示差異，其餘已知差異同上。

**局部同步（例外，#1775）**：取自 trip-planner-api 分支 `feat/third-party-mcp`（fa96a94）的匯出，只替換三處：`components.schemas.OauthMisc_AuthRequestInfo`（新增 `client.kind`、`redirect_host`、`localhost_redirect`、`mcp`）、新增 `components.schemas.OauthMisc_AuthRequestApproveBody`，以及 `paths['/api/oauth/authorize/requests/{id}/approve']`（新增選填 requestBody 與 400 說明）。理由與上一段相同，`--against` 的已知差異也一樣。

**局部同步（例外，#1784）**：取自 trip-planner-api 分支 `ticket/121-oauth-request-gone`（2ce6eb0）的匯出，只替換四處的 `responses`：`paths['/api/oauth/authorize/requests/{id}'].get`、`.../approve`、`.../deny`、`.../intent` 的 post（授權請求不存在、已過期、已使用改回 410 `OAUTH_REQUEST_GONE`，trip-planner-api#121；GET 不再有 400）。引用的 `ApiError` 原本就一致。理由與上一段相同，`--against` 的已知差異也一樣；api 那張票合併進 `feat/third-party-mcp` 後內容不變。

**局部同步（例外，trip-planner-api#127）**：`components.schemas.Signup_ShareListItem` 取自 trip-planner-api 分支 `ai-retire/127-visible-sections`（1196e3e）的匯出，只替換這一個 schema（`visibleSections` 由 JSON 字串改為區塊 enum 陣列）。web 的 `ShareLinkRow.visibleSections` 型別仍維持 `string | string[]`，部署中的舊版 api 回字串也能正常顯示。理由與上面相同，`--against` 的已知差異也一樣。

**局部同步（例外，#1792）**：取自 trip-planner-api 分支 `feat/retire-builtin-ai`（aaa9d38）的匯出，只替換六個 schema：`Trips_HealthReport`（新增選填 `sourceBotName`、`generatedAt`）與 `Notes_Flight`、`Notes_Lodging`、`Notes_Reservation`、`Notes_PretripNote`、`Notes_EmergencyContact`（新增必填 `botName`、`botWrittenAt`；航班、住宿、預訂另新增 `origin`、`managedBy`、`semanticKey`）。健檢頁與筆記頁要顯示來源 Bot，同一份匯出的其他差異不跟著帶進來；理由與上一段相同，`--against` 的已知差異也一樣。

**局部同步（例外，#1846）**：取自 trip-planner-api 分支 `integration/expense-split`（5df6c02）的匯出，只加入 `paths['/api/currencies'].get`、`paths['/api/trips/{id}/ledger'].get`，以及它們引用的 `CurrencyList`、`Currency`、`ExpenseLedger`、`ExpenseSettings`、`ExpenseMember`、`Expense`、`Repayment`（逐字複製，其餘不動）。衝突待處理畫面要用幣別的小數位數格式化金額、用分帳成員的名字顯示付款人與「對方」；分帳的其他端點等分帳整份上線再整份同步，`--against` 的已知差異同上。

**局部同步（例外，#1848）**：取自 trip-planner-api 分支 `integration/expense-split`（0ab36b8）的匯出，只加入 `/api/currencies`（GET）、`/api/trips/{id}/expense-settings`（GET、PATCH）兩條路徑，以及它們引用的 `Currency`、`CurrencyList`、`ExpenseSettings`、`ExpenseSettingsPatch`、`ExpenseCurrencyInUseError`，逐字複製、依匯出的順序插入，其餘不動（`ApiError` 原本就一致）。行程表單的幣別區塊要用這些端點，分帳的其他端點不跟著帶進來；理由與上面相同，`--against` 的已知差異也一樣。

**局部同步（例外，#1850）**：取自 trip-planner-api 分支 `integration/expense-split`（5df6c02）的匯出，接著 #1846、#1848 再加入 `paths['/api/trips/{id}/expense-members/{memberId}']`、`paths['/api/trips/{id}/expenses/{expenseId}']`、`paths['/api/trips/{id}/repayments/{repaymentId}']`（各為 PUT、PATCH、DELETE），以及它們引用、尚未存在的 schema（`ExpenseInvalidError`、`ExpenseMemberStaleError`、`ExpenseMemberCreate`、`ExpenseMemberPatch`、`ExpenseDeleted`、`ExpenseCreate`、`ExpenseStaleError`、`ExpensePatch`、`RepaymentCreate`、`RepaymentStaleError`、`RepaymentPatch`），逐字複製、依匯出的順序插入，其餘不動。至此 api 整合分支的分帳端點都已在契約裡；`--against` 的已知差異同上。

**局部同步（例外，#1827 code review）**：取自 trip-planner-api 分支 `exp/review-fixes`（98421f9）的匯出，只替換已在契約裡的分帳項目：`paths['/api/trips/{id}/expense-members/{memberId}']`、`paths['/api/trips/{id}/expenses/{expenseId}']`、`paths['/api/trips/{id}/repayments/{repaymentId}']`，以及 `ExpenseSettings`、`ExpenseMember`（新增必填、可為 null 的 `createdByBot`、`updatedByBot`）、`ExpenseInvalidError`（違反分帳規則的錯誤碼由 `EXPENSE_INVALID` 改為 `DATA_VALIDATION`，照舊帶 `reason`），逐字複製，其餘不動。`--against` 的已知差異同上。

**局部同步（例外，#1891）**：取自 trip-planner-api 分支 `fix/1891-destination-country`（af9559f）的匯出，只替換五個 schema：`Trips_DestinationInput`、`Trips_TripDestination`（新增 `country`）、`Trips_CreateBody`、`Trips_UpdateBody`（新增選填 `destination_countries`）、`Trips_Trip`（新增 `destinationCountries`），逐字複製，其餘不動；`Trips_CreateBody`、`Trips_UpdateBody` 的 `countries` 說明原本落後，一併更新。欄位在契約裡是必回，但尚未更新的正式 api 不會回，web 讀取時當成沒有資料。`--against` 的已知差異同上。
