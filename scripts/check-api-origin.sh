#!/bin/sh
# 守住「哪個環境連哪個 api」的原始檔設定(#1825);CI 的 release-guards 與本機都能跑。
#   - .env.production 的 VITE_API_BASE_URL 是 production api,不是 stage;不帶 staging 環境值
#   - .env.staging 的 VITE_API_BASE_URL 是 stage api,VITE_APP_ENVIRONMENT=staging
#   - public/_headers 沒有寫死的 api 網址,只有佔位符 __API_ORIGIN__(build 時依 mode 取代)
# 用法:scripts/check-api-origin.sh [根目錄]
set -eu
root="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
PROD=https://trip-planner-api-production.lean-lean.workers.dev
STAGE=https://trip-planner-api.lean-lean.workers.dev
fail=0
err() { echo "$*" >&2; fail=1; }
val() { sed -n "s/^$2=//p" "$root/$1" | tail -1; }

[ "$(val .env.production VITE_API_BASE_URL)" = "$PROD" ] || err ".env.production 的 VITE_API_BASE_URL 必須是 $PROD"
[ "$(val .env.staging VITE_API_BASE_URL)" = "$STAGE" ] || err ".env.staging 的 VITE_API_BASE_URL 必須是 $STAGE"
[ "$(val .env.staging VITE_APP_ENVIRONMENT)" = "staging" ] || err ".env.staging 必須有 VITE_APP_ENVIRONMENT=staging"
[ -z "$(val .env.production VITE_APP_ENVIRONMENT)" ] || err ".env.production 不可設 VITE_APP_ENVIRONMENT(production 不顯示 stage 標籤)"
grep -q '__API_ORIGIN__' "$root/public/_headers" || err "public/_headers 缺少佔位符 __API_ORIGIN__"
if grep -qE 'trip-planner-api[a-z-]*\.lean-lean\.workers\.dev' "$root/public/_headers"; then
  err "public/_headers 不可寫死 api 網址(只能用佔位符 __API_ORIGIN__)"
fi
exit "$fail"
