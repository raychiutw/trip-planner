#!/usr/bin/env bash
# staging 建置產物檢查：dist 不得半連正式、半連 staging。用法：scripts/check-staging-dist.sh [dist 目錄，預設 dist]
# 1. dist 內不得有正式 api 網址；唯一例外是公開 MCP 網址 `${PROD_API}/mcp`（src/lib/accessTokens.ts 的 PUBLIC_MCP_URL，刻意固定正式）。
# 3. Sentry 隔離：dist 不得含正式 Sentry 主機，_headers 不得有 Report-To／report-to／report-uri（端點從 public/_headers 讀，不寫死）。
# 2. dist/_headers 的 CSP connect-src 必須含 staging api origin、不含正式 api origin。
set -euo pipefail
. "$(dirname "$0")/staging-env.sh"
dist="${1:-dist}"

[ -d "$dist" ] || { echo "找不到 $dist，請先建置" >&2; exit 1; }

headers="$dist/_headers"
[ -f "$headers" ] || { echo "找不到 $headers" >&2; exit 1; }
connect="$(grep -o 'connect-src[^;]*;' "$headers" | head -1 || true)"
[ -n "$connect" ] || { echo "$headers 找不到 CSP connect-src，格式可能變了" >&2; exit 1; }
case " ${connect//;/ } " in *" $STAGING_API "*) ;; *) echo "CSP connect-src 沒有 staging api origin：$STAGING_API" >&2; exit 1 ;; esac
case "$connect" in *"$PROD_API"*) echo "CSP connect-src 還放行正式 api origin：$PROD_API" >&2; exit 1 ;; esac

# 先剝掉例外（公開 MCP 網址），剩下還出現正式 api 網址就是漏網
leaks="$({ grep -rhoF "$PROD_API" "$dist" 2>/dev/null || true; } | wc -l | tr -d ' ')"
mcp="$({ grep -rhoF "$PROD_API/mcp" "$dist" 2>/dev/null || true; } | wc -l | tr -d ' ')"
if [ "$leaks" != "$mcp" ]; then
  echo "dist 裡還有正式 api 網址（公開 MCP 網址以外），停止：" >&2
  grep -rlF "$PROD_API" "$dist" >&2
  exit 1
fi

# Sentry 隔離
if grep -vE '^[[:space:]]*#' "$headers" | grep -qiE 'report-to|report-uri'; then
  echo "dist/_headers 還有 Report-To／report-to／report-uri（會把 CSP 違規回報到正式 Sentry）" >&2
  exit 1
fi
prod_headers="$(dirname "$0")/../public/_headers"
sentry_hosts="$(grep -oE '[a-z0-9]+\.ingest\.[a-z0-9.]*sentry\.io' "$prod_headers" | sort -u || true)"
[ -n "$sentry_hosts" ] || { echo "public/_headers 讀不到正式 Sentry 端點，格式可能變了" >&2; exit 1; }
for h in $sentry_hosts; do
  if grep -rqF "$h" "$dist"; then
    echo "dist 內含正式 Sentry 主機（${h}），staging 錯誤會進正式 Sentry：" >&2
    grep -rlF "$h" "$dist" >&2
    exit 1
  fi
done

echo "staging dist 檢查通過"
