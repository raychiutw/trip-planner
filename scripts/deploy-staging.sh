#!/usr/bin/env bash
# 部署 staging 網頁版：連 staging api 的網頁，給 Tripline Beta App 的登入頁（授權流程把使用者導到 ${STAGING_WEB}/oauth/authorize）用。
# 單一來源：GitHub Actions（.github/workflows/staging-web.yml，master push 觸發）與手動退路都跑這支。
#
# - 網址：https://staging.trip-planner-dby.pages.dev（Cloudflare Pages 的 branch alias，不影響正式部署）
# - 與正式版只差兩處：VITE_API_BASE_URL 指 staging api；CSP connect-src 的 api origin 換成 staging api。
# - Sentry 隔離：建置時明確清空 VITE_SENTRY_DSN（process env 優先於 .env 檔），並移除 _headers 的 Report-To／report-to，staging 錯誤與 CSP 回報不進正式 Sentry。
# - 驗證：建置後先跑 scripts/check-staging-dist.sh；部署後跑 scripts/staging-smoke.sh（設 SKIP_SMOKE=1 可略過；NO_DEPLOY=1 只建置＋檢查、不部署）。
# - 憑證：CI 用 CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID；手動則用已登入的 wrangler（OAuth session）。
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/staging-env.sh

VITE_SENTRY_DSN= VITE_API_BASE_URL="$STAGING_API" npm run build

headers="dist/_headers"
grep -qF "$PROD_API" "$headers" || { echo "dist/_headers 找不到正式 api origin，CSP 格式可能變了，停止部署" >&2; exit 1; }
sed -i.bak "s#${PROD_API}#${STAGING_API}#g" "$headers" && rm "$headers.bak"
# 移除 Report-To header 行與 CSP 的 report-to 指令（指向正式 Sentry）
sed -i.bak -e '/^[[:space:]]*Report-To:/d' -e 's/; *report-to [^;[:space:]]*//g' "$headers" && rm "$headers.bak"
scripts/check-staging-dist.sh dist

# PR 只驗建置產物、不部署（NO_DEPLOY=1）
[ "${NO_DEPLOY:-}" = "1" ] && exit 0

npx wrangler pages deploy dist --project-name=trip-planner --branch=staging --commit-dirty=true

[ "${SKIP_SMOKE:-}" = "1" ] || scripts/staging-smoke.sh
