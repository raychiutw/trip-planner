# Contributing

新手上路指南。跑過一遍就能動手改 code。

## Prerequisites

| 工具 | 版本 | 用途 |
|------|------|------|
| Node.js | 22+ | vite, wrangler, vitest（CI 用 22；package.json 目前無 `engines` 欄位強制此版本）|
| npm | 10+ | 隨 Node 來的那個就行 |
| bun | 1.0+ | google-poi-*.ts scripts (cron backfill / refresh / quota monitor) |
| git | 任何近代版本 | — |
| [gh CLI](https://cli.github.com/) | 任何 | 開 PR、查 CI |
| AI coding agent | — | 依 `AGENTS.md` 執行專案工作流（非必須）|

Cloudflare Wrangler 不用先裝，`npm install` 會帶進來。

## 從零開始

```bash
# 1. clone + install
git clone https://github.com/raychiutw/trip-planner.git
cd trip-planner
npm install

# 2. 建本機 D1（會從 production dump 還原一份 SQLite 到本機）
npm run dev:init

# 3. 啟動 dev server（vite 5173 + wrangler pages dev 8788）
npm run dev
```

打開 http://localhost:5173 — 看到行程首頁就成功。

### `.dev.vars`

不需要。舊入口（Pages Functions API）與 mock auth 已隨 #1627 刪除；`functions/s`、`functions/trip` 只讀 `wrangler.toml` 的 `DB` binding。API 的本機設定在 trip-planner-api repo。

### 本機開發連新 api（CORS）

web 的所有 API 請求與認證都送到 `VITE_API_BASE_URL`（新 api，跨網域）。新 api 的 CORS 是白名單制：
請求帶 `Origin` 但不在 `ALLOWED_ORIGINS` → 403（preflight 也一樣）；沒有 `Origin` 才放行。
production 只放 `https://trip-planner-dby.pages.dev`，staging 沒設，所以 `http://localhost:5173` 直連一律被擋。
**不要為了本機開發放寬 production 的 `ALLOWED_ORIGINS`，也不要加 `*`。**

**做法 A：vite 代理（公開唯讀端點，已驗證）** — 瀏覽器同源打 `/api`，由 vite 轉送並移除 `Origin`，不需 CORS：

```bash
# .env.local（範本見 .env.local.example）
VITE_API_BASE_URL=http://localhost:5173
DEV_API_PROXY_TARGET=https://trip-planner-api.lean-lean.workers.dev   # staging；不設則是 http://localhost:8788
npm run dev:vite
```

限制：DPoP 的 `htu` 綁 api 自己的網址，經代理的登入（`/api/oauth/*`）**未驗證、不保證可用**；寫入請改做法 B。
代理指向 production 時只打公開唯讀端點。

**做法 B：本機跑新 api（登入／寫入，未在本 repo 驗證）** — 在 `trip-planner-api` repo：
`.dev.vars` 設 `ALLOWED_ORIGINS=http://localhost:5173`、`PUBLIC_ORIGIN=http://localhost:8787`，
secret（`SESSION_SECRET`、`OAUTH_SIGNING_PRIVATE_KEY`）一律用本機自己產生的測試值，不複製任何環境的真實值；
`wrangler dev` 起在 8787，web 的 `.env.local` 設 `VITE_API_BASE_URL=http://localhost:8787`（不設 `DEV_API_PROXY_TARGET`）。
新 api 的 `validate-redirect-uris` 允許 `http://localhost` 的 redirect URI，但 `tripline-web` client 要在本機 D1 登記 `http://localhost:5173/...`。

### staging 網頁版（Beta App 的登入頁）

Tripline Beta App 連 staging api；登入時 api 把使用者導到 `${WEB_ORIGIN}/oauth/authorize`，這頁要由**連 staging api 的網頁版**提供：`https://staging.trip-planner-dby.pages.dev`（Cloudflare Pages 的 branch alias，不影響正式部署）。staging api 的 `WEB_ORIGIN`、`ALLOWED_ORIGINS` 設在 trip-planner-api 的 `wrangler.toml` 頂層 `[vars]`。

**自動部署**：`.github/workflows/staging-web.yml` 在 master push（及手動觸發）時以 staging api 重新建置、把 CSP 的 api origin 換成 staging、檢查產物、部署，最後跑煙霧檢查；PR 只建置＋檢查產物、不部署。PR 預覽與正式網頁版的部署（Cloudflare Pages Git 整合）完全不變。

單一來源在三支腳本，workflow 與手動共用：
- `scripts/deploy-staging.sh`：建置、換 CSP、跑產物檢查、`wrangler pages deploy --branch=staging`、跑煙霧檢查。`NO_DEPLOY=1` 只建置＋檢查；`SKIP_SMOKE=1` 略過煙霧檢查。不帶 `VITE_SENTRY_DSN`，staging 錯誤不進正式 Sentry。
- `scripts/check-staging-dist.sh`：dist 不得有正式 api 網址（公開 MCP 網址 `…/mcp` 是刻意固定正式的例外）；CSP `connect-src` 必含 staging api、不含正式 api。單元測試：`tests/unit/check-staging-dist.test.ts`。
- `scripts/staging-smoke.sh`：Beta client 的 authorize 要 302 到 staging 網頁的 `/oauth/authorize`、該頁 200、從 staging 網頁 origin 對 api 登入端點的 CORS 預檢要 204 且放行該 origin。

**GitHub secrets（擁有者設定）**：`CLOUDFLARE_API_TOKEN`（只給 Account › Cloudflare Pages › Edit）、`CLOUDFLARE_ACCOUNT_ID`。沒設時 master 上的 workflow 會在部署步驟失敗。

**壞了看哪裡**：workflow 紅燈先看是「Build, check and deploy」（建置／產物檢查／憑證）還是「Smoke test」（authorize 導向錯＝api 的 `WEB_ORIGIN`；預檢失敗＝api 的 `ALLOWED_ORIGINS`）。手動退路：從乾淨的 master 跑 `./scripts/deploy-staging.sh`（需已登入 wrangler）。

## 每次改 code 前

**先讀 [AGENTS.md](AGENTS.md)。** 本專案以 Matt Pocock 官方技能鏈為預設：依工作規模走 `/grill-with-docs → /to-spec → /to-tickets → /implement → /code-review`，再套用 Tripline 的 feature branch、驗證與 PR 規則；小型且已定案的單一 session 變更可直接進 `/implement`。

## 測試

```bash
npm run typecheck          # TypeScript 零錯誤
npm run typecheck:functions  # Pages Functions（OG meta）型別檢查
npm test                   # vitest unit + integration（實測耗時見下方說明，數量看它自己的輸出）
npm run test:e2e           # Playwright（要先開 dev server）
```

**`npm test` 不便宜，別當成隨手跑一次沒成本。** 本機實測約 **80–90 秒**（2026-07-25 快照，Apple Silicon）。原因是 `--maxWorkers=2` 限流，那是拆分前為了 Miniflare D1 建置成本留下的限流（舊入口與其 D1 測試已於 #1627 刪除，是否可放寬另評估）。

測試數量刻意不寫死在這裡 —— 它每週都在變，寫下來就會腐爛。要知道規模直接看 `npm test` 的輸出。

### 測試分層

- **unit** (`tests/unit/`) — 純邏輯 / lib / hooks / 元件 render
- **e2e** (`tests/e2e/`) — Playwright，完整使用者流程

### 什麼情況要加測試

本 repo 採 TDD：**任何 production code 變更必須先有對應失敗測試**。

- 新函式 → 新 unit test
- 修 bug → 先寫一個能重現 bug 的 failing test，再修
- 新 endpoint → 新 api integration test
- 新使用者流程 → 新 e2e test
- 改 conditional（`if/else`、`switch`）→ 兩條路徑都要測
- 改 error handler → 測能觸發 error 的 case

## Commit & Branch

### Branch 命名

```
feat/<短描述>    新功能
fix/<短描述>     bug 修復
refactor/<>     重構（行為不變）
docs/<>         文件
test/<>         只加測試
chore/<>        建置 / 工具 / 格式
```

### Commit Message

遵循 [Conventional Commits](https://www.conventionalcommits.org/)：

```
<type>(<scope>): <短標題，繁體中文>

<可選 body，解釋 WHY>
```

`<type>` 用 `feat` / `fix` / `docs` / `refactor` / `test` / `chore` / `style` / `perf`。

範例：

```
fix(daynav): scroll spy 閾值從 navH+10 改為視窗上 1/3

Bug：右上角 DayNav active pill 與視覺主畫面不同步...
```

### PR 流程

```bash
# 1. 開 branch + 做事
git checkout -b fix/my-bug

# 2. 跑工作流（完整規則見 AGENTS.md）
#    本地至少確保：
npm run typecheck && npm test

# 3. 開 PR（如果裝了 gh CLI）
gh pr create --base master --title "fix: ..." --body "..."
```

**禁止直接 push master。** 必須走 feature branch + PR。

## 專案結構速查

完整架構見 [ARCHITECTURE.md](ARCHITECTURE.md)。速查版：

```
src/
├── entries/main.tsx      SPA 入口
├── pages/                TripPage / ManagePage / AdminPage
├── components/           trip/ + shared/
├── hooks/                useTrip / useDarkMode / usePrintMode ...
├── lib/                  apiClient / mapRow / scrollSpy ...
└── types/

functions/s、functions/trip  Pages Functions（僅 OG meta，TS）
migrations/               D1 schema（0001 ~ 00NN，idempotent）
css/tokens.css            唯一 CSS 檔（Tailwind 4 @theme）
tests/                    unit / e2e
scripts/                  init-local-db, dump-d1, daily-check, poi-enrich-batch ...
```

## 常見任務速查

| 任務 | 指令 |
|------|------|
| 啟動本機開發 | `npm run dev` |
| 重建本機 D1 | `npm run dev:reset`（會清空再重建）|
| 型別檢查 | `npm run typecheck` |
| 跑所有測試 | `npm run test:all` |
| 看某個 hook 有什麼測試 | `ls tests/unit/ \| grep -i <hook-name>` |
| 新增 migration | 在 `migrations/` 加新檔 `00NN_<名稱>.sql`，用 `IF NOT EXISTS` |
| 查 API log | 上 production D1：`wrangler d1 execute trip-planner-db --remote --command "SELECT * FROM api_logs ORDER BY created_at DESC LIMIT 10"` |

## 遇到問題

1. **本機 API 錯誤** — API 在 trip-planner-api repo，先確認 `VITE_API_BASE_URL` 指向的 api 可用，見上方「本機開發連新 api」。
2. **測試 flaky** — 跑 `npm test -- --run <file>` 單檔重跑；仍 flaky 的話回報 issue，不要 retry 掩蓋問題。
3. **CF Pages build 失敗** — 多半是 `vite build` 出錯或 migration 沒 idempotent。看 GitHub Actions log。
4. **Playwright 找不到 element** — 本機 POI 資料可能缺失。v2.29.0 後 POI 走 `pois` master + `trip_entry_pois` junction (trip_pois 已 DROP)。用 production URL 跑 e2e，或重建本機 D1。

## 其他文件

- [README.md](README.md) — 使用者介紹
- [ARCHITECTURE.md](ARCHITECTURE.md) — 系統架構
- [DESIGN.md](DESIGN.md) — 設計系統
- [AGENTS.md](AGENTS.md) — 開發工作流與發布規則
- [CLAUDE.md](CLAUDE.md) — 專案事實、命名歷史與 agent 規則
- [CHANGELOG.md](CHANGELOG.md) — 版本紀錄
- [TODOS.md](TODOS.md) — 已知待辦

歡迎開 issue 或 PR。
