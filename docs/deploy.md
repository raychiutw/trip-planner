# 部署與發版（stage／production 分流，#1825）

照 purrdr.ios 的 beta／正式分流（ADR-0026）。**合併 master 只部署 stage；正式上線只能由維護者手動觸發。**

## 流程

| | stage | production |
|---|---|---|
| workflow | `deploy-staging.yml` | `deploy-production.yml` |
| 觸發 | push master（`paths-ignore`：`**/*.md`、`docs/**`）；沒有手動入口，同 commit 重新部署用 Re-run | 只有 `workflow_dispatch`，限 master（非 master 觸發時第一個 job 明確失敗） |
| build | `npm run build:staging`（Vite mode `staging`，連 stage api） | `npm run build` |
| 部署 | `wrangler pages deploy --branch=staging`（別名 `https://staging.<專案>.pages.dev`，Pages preview、staging D1） | `--branch=master`（production） |
| 版本號 | `scripts/beta-version.sh`：max(最近正式 tag 的 x.y.(z+N), package.json)，以 `VITE_APP_VERSION` 注入 | `package.json` 版本 |
| Release | 不建 | 建 `v<版本>`，說明取自 `CHANGELOG.md` |

- production 前置（`scripts/production-preflight.sh`）：版本是 x.y.z 且大於最近 tag、CHANGELOG 有 `## [x.y.z] - 日期` 段落、tag／Release 尚未存在、同內容已成功部署 stage（只改文件的 commit 不部署 stage，所以往前找到實際部署的 commit）。
- 產物掃描（`scripts/scan-dist.sh <mode>`）在部署之前：不含另一個環境的 api 網址（零例外）、JS bundle 含本環境的 api 網址、`_headers` 的 CSP 連本環境、`version.json` 環境值相符。
- `public/_headers` 的 CSP `connect-src` 只寫佔位符 `__API_ORIGIN__`，build 時由 `vite.config.ts` 外掛依該 mode 的 `VITE_API_BASE_URL` 取代；build 也產出 `dist/version.json`。
- `npm run build`／`build:staging` 會拒絕環境變數殘留的 `VITE_API_BASE_URL`／`VITE_APP_ENVIRONMENT`（它們會蓋過 `.env.<mode>`）；本機 e2e 要覆寫時直接用 `vite build`。
- dist 存成 artifact（`dist-<環境>-<run id>`），Re-run 沿用不重建；`wrangler` 上傳逾時自動重試 3 次。

## 守門

結構式解析 YAML（Psych 語法樹，註解不算）：
- `scripts/workflow-guards.rb`：共同不變式，**與 purrdr.ios 同一份實作**（檔頭註明來源 commit；要改先改 purrdr.ios 再同步）——鎖 commit、不容錯、機密只在步驟層 env、concurrency、單一 YAML 文件、shell 只能 bash。
- `scripts/workflow-spec-{staging,production}.rb`（工具在 `scripts/workflow_requirements.rb`）：這兩支 workflow 專屬的必要項與禁止項。
- `scripts/check-{staging,production}-workflow.sh` 串起兩者；`scripts/check-api-origin.sh` 守 env 檔與 `_headers`。
- 測試與 mutation：`scripts/tests/`（`workflow-guard-mutations.sh` 為共用清單），CI 的 `release-guards` job 執行。改 workflow 結構要同步改守門與測試。

## 發版

1. 開 PR：遞增 `package.json` 版本、`CHANGELOG.md` 寫 `## [x.y.z] - 日期` 段落。
2. 合併 → stage 自動部署；在 stage 驗證。
3. 維護者手動觸發 `deploy-production.yml`（Actions → Run workflow，branch 選 master）。

## 第一次切換（Pages Git 整合 → Actions 部署）

**順序很重要**：Pages 的 Git 整合與新 workflow 同時啟用會重複部署；都停用則上不了線。程式不假設後台已改。

前置（使用者手動）：基準 tag `v2.62.2` 已推送；GitHub environment `staging`、`production`（部署分支限定 `master`、無審核人）；Actions 變數 `CF_PAGES_PROJECT`；secrets `CLOUDFLARE_API_TOKEN`（Pages Edit 權限）、`CF_ACCOUNT_ID`；Pages Preview 環境的 Functions 變數與 secrets；trip-planner-api 已設好 stage 的 `ALLOWED_ORIGINS`／`WEB_ORIGIN`（含 stage 別名網址）並部署，web OAuth 允許 stage origin。

1. **合併導入本機制的 PR。** 此時 Pages 的 Git 整合還開著，這次合併仍會照舊自動上 production（最後一次舊式上線）；同時 `deploy-staging.yml` 會第一次跑。
2. **確認 stage**：workflow 成功、`https://staging.<專案>.pages.dev/version.json` 的版本與環境正確、stage 網頁能登入並連到 stage api。
3. **關閉 Pages 的 Git 整合自動建置**（Pages 後台 → 設定 → 建置 → 暫停自動部署／中斷 Git 連結）。先關（早於步驟 2 通過）會造成上線中斷；不關則合併仍直接上線、分流失效。
4. **第一次手動正式發版**：開遞增版本的發版 PR、合併並確認 stage 後，手動觸發 `deploy-production.yml`；確認 production 網頁與 `/version.json`。

回退（任何一步出問題）：
- 重新開啟 Pages 的 Git 整合自動建置（或重新連結 Git），並在 Actions 停用（Disable）`deploy-staging.yml` 與 `deploy-production.yml`，即回到「合併 master 直接上 production」。
- production 已部署錯誤版本：在 Pages 後台的 Deployments 把先前的 production 部署 Rollback；再修正後重發。
