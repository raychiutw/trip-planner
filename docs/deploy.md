# 部署與發版（stage／production 分流，#1825）

照 purrdr.ios 的 beta／正式分流（ADR-0026）。**合併 master 只部署 stage；正式上線只能由維護者手動觸發。**

## 流程

| | stage | production |
|---|---|---|
| workflow | `deploy-staging.yml` | `deploy-production.yml` |
| 觸發 | push master（`paths-ignore`：`**/*.md`、`docs/**`）；沒有手動入口，同 commit 重新部署用 Re-run | 只有 `workflow_dispatch`，限 master（非 master 觸發時第一個 job 明確失敗） |
| build | `npm run build:staging`（Vite mode `staging`，連 stage api） | `npm run build` |
| 部署 | `wrangler pages deploy --branch=staging`（別名 `https://staging.trip-planner-dby.pages.dev`，Pages preview） | `--branch=master`（production） |
| 版本號 | `scripts/beta-version.sh`：max(最近正式 tag 的 x.y.(z+N), package.json)，以 `VITE_APP_VERSION` 注入 | `package.json` 版本 |
| Release | 不建 | 建 `v<版本>`，說明取自 `CHANGELOG.md` |

- production 前置（`scripts/production-preflight.sh`）：版本是 x.y.z 且大於最近 tag、CHANGELOG 有 `## [x.y.z] - 日期` 段落、tag／Release 尚未存在、同內容已成功部署 stage（只改文件的 commit 不部署 stage，所以往前找到實際部署的 commit）。
- 產物掃描（`scripts/scan-dist.sh <mode>`）在部署之前：不含另一個環境的 api 網址（零例外）、JS bundle 含本環境的 api 網址、`_headers` 的 CSP 連本環境、`version.json` 環境值相符。
- `public/_headers` 的 CSP `connect-src` 只寫佔位符 `__API_ORIGIN__`，build 時由 `vite.config.ts` 外掛依該 mode 的 `VITE_API_BASE_URL` 取代；build 也產出 `dist/version.json`。
- `npm run build`／`build:staging` 會拒絕環境變數殘留的 `VITE_API_BASE_URL`／`VITE_APP_ENVIRONMENT`（它們會蓋過 `.env.<mode>`）；本機 e2e 要覆寫時直接用 `vite build`。
- dist 存成 artifact（`dist-<環境>-<run id>`），Re-run 沿用不重建；`wrangler` 只在逾時時重試 1 次（間隔 30 秒，`scripts/retry-on-timeout.sh`），權限或設定錯誤直接失敗。
- production 部署前確認這份內容已完整驗證（見下方「CI」）：有紀錄就不重測；CI 還在跑就直接失敗，等它結束再觸發一次；沒有紀錄就先跑整套 CI。

## CI

`ci.yml` 只有一個 job，在一台 runner 依序跑，前面失敗就停。要跑多少由 `scripts/ci-scope.sh` 決定：

| 情況 | 範圍 |
|---|---|
| 草稿 PR | 快速檢查：結構守門、契約、型別、lint、單元測試 |
| 可審查的 PR（含草稿轉為可審查） | 完整驗證：再加腳本測試、兩種 build、E2E（chromium、mobile-safari）、HIG、新 api、離線 |
| 合併後，tree 與 PR 完整驗證過的完全相同 | 不重跑 |
| 其他 push master（直接 push、內容不同、squash、查不到） | 完整驗證 |

- 完整驗證全部成功後，最後一步上傳 artifact `full-ci-<tree>`（保留 30 天）。`scripts/full-ci-evidence.sh` 只認這個紀錄，不看「CI 成功」：草稿的快速檢查與略過的執行也會顯示成功。
- 推送還會改的內容時用草稿 PR，寫完再標為可審查，完整驗證就只跑一次。
- 每日排程：`mobile-chrome.yml`（主分支有新 commit 才跑）、`lighthouse.yml`（對 stage 量測，有新部署才跑）。失敗的那天不算，隔天會再跑。

## 守門

結構式解析 YAML（Psych 語法樹，註解不算）：
- `scripts/workflow-guards.rb`：共同不變式，**與 purrdr.ios 同一份實作**（檔頭註明來源 commit；要改先改 purrdr.ios 再同步）——鎖 commit、不容錯、機密只在步驟層 env、concurrency、單一 YAML 文件、shell 只能 bash。
- `scripts/workflow-spec-{ci,staging,production}.rb`（工具在 `scripts/workflow_requirements.rb`）：這三支 workflow 專屬的必要項與禁止項。
- `scripts/check-{staging,production}-workflow.sh` 串起兩者；`scripts/check-ci-workflow.sh` 守 `ci.yml`（單一 job、各步驟的條件與順序、紀錄只在完整驗證成功後留下）；`scripts/check-api-origin.sh` 守 env 檔與 `_headers`。
- 測試與 mutation：`scripts/tests/`（`workflow-guard-mutations.sh` 為共用清單），CI 的完整驗證會執行。改 workflow 結構要同步改守門與測試。

## 發版

1. 開 PR：依 [`versioning.md`](versioning.md) 遞增版本、`CHANGELOG.md` 寫 `## [x.y.z] - 日期` 段落。
2. 合併 → stage 自動部署；在 stage 驗證。
3. 維護者手動觸發 `deploy-production.yml`（Actions → Run workflow，branch 選 master）。

## Cloudflare 與 GitHub 設定

- Pages 專案（`trip-planner`）的**正式站自動部署要關閉**，否則合併仍會直接上線。PR 的預覽部署供人工檢視，CI 不依賴它。
- GitHub environment `staging`、`production`：部署分支限定 `master`。
- Actions 變數：`CF_PAGES_PROJECT`、`VITE_SENTRY_DSN`（正式站的 Sentry 回報網址；沒設時正式部署會在掃描時失敗）、`VITE_GOOGLE_MAPS_BROWSER_KEY`（網頁地圖金鑰；沒設時 stage 與正式部署都會在掃描時失敗）。
- Secrets：`CLOUDFLARE_API_TOKEN`（Pages Edit）、`CLOUDFLARE_ACCOUNT_ID`。

## 回退

- 正式站版本有問題：在 Pages 的 Deployments 把先前的正式部署 Rollback，修正後再發新版。
- 要回到「合併就上線」：在 Pages 重新開啟正式站自動部署，並停用兩支部署 workflow。
