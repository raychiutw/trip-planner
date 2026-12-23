# 部署與發版（stage／production 分流，#1825）

照 purrdr.ios 的 beta／正式分流（ADR-0026）。**合併 master 只部署 stage；正式上線只能由維護者手動觸發。**

## 流程

| | stage | production |
|---|---|---|
| workflow | `deploy-staging.yml` | `deploy-production.yml` |
| 觸發 | push master（`paths-ignore`：`**/*.md`、`docs/**`）；沒有手動入口，同 commit 重新部署用 Re-run | 只有 `workflow_dispatch`，限 master（非 master 觸發時第一個 job 明確失敗） |
| build | `npm run build:staging`（Vite mode `staging`，連 stage api） | `npm run build` |
| 部署 | `wrangler pages deploy --branch=staging`（別名 `https://staging.trip-planner-dby.pages.dev`，Pages preview、staging D1） | `--branch=master`（production） |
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

1. 開 PR：依 [`versioning.md`](versioning.md) 遞增版本、`CHANGELOG.md` 寫 `## [x.y.z] - 日期` 段落。
2. 合併 → stage 自動部署；在 stage 驗證。
3. 維護者手動觸發 `deploy-production.yml`（Actions → Run workflow，branch 選 master）。

## Cloudflare 與 GitHub 設定

- Pages 專案（`trip-planner`）的**正式站自動部署要關閉**，否則合併仍會直接上線。PR 的預覽部署要保留，Lighthouse 檢查會用到。
- GitHub environment `staging`、`production`：部署分支限定 `master`。
- Actions 變數：`CF_PAGES_PROJECT`、`VITE_SENTRY_DSN`（正式站的 Sentry 回報網址；沒設時正式部署會在掃描時失敗）、`VITE_GOOGLE_MAPS_BROWSER_KEY`（網頁地圖金鑰；沒設時 stage 與正式部署都會在掃描時失敗）。
- Secrets：`CLOUDFLARE_API_TOKEN`（Pages Edit）、`CLOUDFLARE_ACCOUNT_ID`。

## 回退

- 正式站版本有問題：在 Pages 的 Deployments 把先前的正式部署 Rollback，修正後再發新版。
- 要回到「合併就上線」：在 Pages 重新開啟正式站自動部署，並停用兩支部署 workflow。
