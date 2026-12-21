#!/usr/bin/env bash
# staging 部署後煙霧檢查（Beta 登入鏈）：任一步失敗即非 0。會對 staging 發 3 個請求；其中 authorize 會在 staging 寫一筆 10 分鐘 TTL 的授權請求（到期自動失效）。
# 1. Beta client 的 authorize 請求 302 到 ${STAGING_WEB}/oauth/authorize
# 2. 該授權頁 HTTP 200
# 3. 從 staging 網頁 origin 對 staging api 登入端點的 CORS 預檢：204 且 Access-Control-Allow-Origin 等於 staging 網頁 origin
set -euo pipefail
. "$(dirname "$0")/staging-env.sh"
fail() { echo "煙霧檢查失敗：$*" >&2; exit 1; }
CB="https://trip-planner-dby.pages.dev/mobile/beta/oauth/callback"

# 1. authorize → 302（code_challenge 是固定的 43 字元測試值，不對應任何真實 verifier）
q="response_type=code&client_id=tripline-mobile-beta&redirect_uri=${CB}&scope=openid%20profile%20email&state=smoke&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256"
hdr="$(curl -sS -m 30 -o /dev/null -D - "${STAGING_API}/api/oauth/authorize?${q}")" || fail "authorize 請求連不上"
code="$(printf '%s' "$hdr" | head -1 | awk '{print $2}')"
loc="$(printf '%s' "$hdr" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')"
[ "$code" = "302" ] || fail "authorize 回 $code（預期 302）"
case "$loc" in "${STAGING_WEB}/oauth/authorize"*) ;; *) fail "authorize 導向 ${loc:-（無 Location）}，預期 ${STAGING_WEB}/oauth/authorize" ;; esac

# 2. 授權頁載入
page="$(curl -sS -m 30 -o /dev/null -w '%{http_code}' "$loc")" || fail "授權頁連不上"
[ "$page" = "200" ] || fail "授權頁回 $page（預期 200）"

# 3. CORS 預檢
pre="$(curl -sS -m 30 -o /dev/null -D - -X OPTIONS "${STAGING_API}/api/oauth/login" \
  -H "Origin: ${STAGING_WEB}" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type")" || fail "預檢連不上"
pcode="$(printf '%s' "$pre" | head -1 | awk '{print $2}')"
acao="$(printf '%s' "$pre" | tr -d '\r' | awk 'tolower($1)=="access-control-allow-origin:"{print $2}')"
[ "$pcode" = "204" ] || fail "預檢回 $pcode（預期 204）"
[ "$acao" = "$STAGING_WEB" ] || fail "預檢 Access-Control-Allow-Origin 是 '${acao}'，預期 ${STAGING_WEB}"
echo "staging 煙霧檢查通過"
