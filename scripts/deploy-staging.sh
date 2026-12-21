#!/usr/bin/env bash
# 部署 staging 網頁版：連 staging api 的網頁，給 Tripline Beta App 的登入頁（授權流程把使用者導到 ${WEB_ORIGIN}/oauth/authorize）用。
#
# - 網址：https://staging.trip-planner-dby.pages.dev（Cloudflare Pages 的 branch alias，不影響正式部署）
# - 與正式版只差兩處：VITE_API_BASE_URL 指 staging api；CSP connect-src 的 api origin 換成 staging api。
# - staging api（trip-planner-api 的 wrangler.toml 頂層 [vars]）的 WEB_ORIGIN、ALLOWED_ORIGINS 必須是上面的網址。
# - 需要已登入 wrangler（OAuth session）。從乾淨的 master 跑；網頁有改且 Beta 要用到時再部署一次。
set -euo pipefail

STAGING_API="https://trip-planner-api.lean-lean.workers.dev"
PROD_API="https://trip-planner-api-production.lean-lean.workers.dev"
cd "$(dirname "$0")/.."

VITE_API_BASE_URL="$STAGING_API" npm run build

headers="dist/_headers"
grep -qF "$PROD_API" "$headers" || { echo "dist/_headers 找不到正式 api origin，CSP 格式可能變了，停止部署" >&2; exit 1; }
sed -i.bak "s#${PROD_API}#${STAGING_API}#g" "$headers" && rm "$headers.bak"
# 例外：Bot 頁給使用者貼進第三方工具的公開 MCP 網址刻意固定是正式環境（src/lib/accessTokens.ts 的 PUBLIC_MCP_URL）。
leaks="$(grep -rhoF "$PROD_API" dist 2>/dev/null | wc -l | tr -d ' ')"
mcp="$(grep -rhoF "$PROD_API/mcp" dist 2>/dev/null | wc -l | tr -d ' ')"
if [ "$leaks" != "$mcp" ]; then
  echo "dist 裡還有正式 api 網址（公開 MCP 網址以外），停止部署：" >&2
  grep -rlF "$PROD_API" dist >&2
  exit 1
fi

npx wrangler pages deploy dist --project-name=trip-planner --branch=staging --commit-dirty=true
