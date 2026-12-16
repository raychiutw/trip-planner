#!/bin/sh
# 部署前掃描建好的 dist(#1825):確認「這份產物屬於這個環境」,錯了就在上傳前失敗。
#   production:不含 stage api 網址與 staging 別名網址;_headers 連的是 production api
#   staging:不含 production api 網址(除了顯示用的 <production api>/mcp);_headers 連的是 stage api
#   兩者:沒有殘留的 __API_ORIGIN__ 佔位符;有 version.json 且環境值相符
# 網址取自 .env.production / .env.staging(scripts/check-api-origin.sh 另守它們不被改壞)。
# 用法:scripts/scan-dist.sh <production|staging> [dist 路徑]
set -eu
mode="${1:?用法:scripts/scan-dist.sh <production|staging> [dist 路徑]}"
dist="${2:-dist}"
root="$(cd "$(dirname "$0")/.." && pwd)"
val() { sed -n 's/^VITE_API_BASE_URL=//p' "$root/$1" | tail -1; }
prod="$(val .env.production)"
stage="$(val .env.staging)"
case "$mode" in
  production) own="$prod"; other="$stage" ;;
  staging) own="$stage"; other="$prod" ;;
  *) echo "未知的環境:$mode(只有 production、staging)" >&2; exit 2 ;;
esac
[ -n "$prod" ] && [ -n "$stage" ] || { echo "讀不到 .env.production 或 .env.staging 的 VITE_API_BASE_URL" >&2; exit 1; }
fail=0
err() { echo "scan-dist($mode):$*" >&2; fail=1; }

[ -d "$dist" ] || { echo "找不到 dist:$dist" >&2; exit 1; }
[ -f "$dist/_headers" ] || err "沒有 _headers"
[ -f "$dist/version.json" ] || err "沒有 version.json"

if grep -rqF '__API_ORIGIN__' "$dist"; then err "殘留佔位符 __API_ORIGIN__"; fi
if [ -f "$dist/_headers" ] && ! grep -qF "connect-src 'self' $own " "$dist/_headers"; then
  err "_headers 的 connect-src 沒有連到 $own"
fi
# 例外:stage 產物裡的 production MCP 網址(`<production api>/mcp`)。那是「連接機器人」頁顯示給使用者貼進第三方工具的字串
# (src/lib/accessTokens.ts 的 PUBLIC_MCP_URL,刻意固定指向正式環境),不是 stage 網頁的連線目標。
all="$(grep -rhoF -- "$other" "$dist" | wc -l | tr -d ' ')"
shown="$(grep -rhoF -- "$other/mcp" "$dist" | wc -l | tr -d ' ')"
if [ "$mode" = staging ]; then
  [ "$all" -eq "$shown" ] || err "產物含另一個環境的 api 網址 $other(只有 $other/mcp 顯示字串可例外)"
elif [ "$all" -gt 0 ]; then
  err "產物含另一個環境的 api 網址 $other"
fi
if [ "$mode" = production ] && grep -rqE 'staging\.[A-Za-z0-9.-]*pages\.dev' "$dist"; then
  err "產物含 staging 別名網址"
fi
if [ -f "$dist/version.json" ] && ! grep -qE "\"environment\": *\"$mode\"" "$dist/version.json"; then
  err "version.json 的環境不是 $mode"
fi
[ "$fail" -eq 0 ] && echo "OK:dist 是 $mode 產物"
exit "$fail"
