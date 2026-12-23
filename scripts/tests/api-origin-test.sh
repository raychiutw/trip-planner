#!/bin/sh
# scripts/check-api-origin.sh 與 scripts/scan-dist.sh 的測試(#1825)。每個 mutation 都要轉紅:sh scripts/tests/api-origin-test.sh
set -u
cd "$(dirname "$0")/../.."
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
expect_ok() { name="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$name"; else bad "$name(預期通過卻失敗)"; fi; }
expect_fail() { name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name(預期失敗卻通過)"; else pass "$name"; fi; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT

PROD=https://trip-planner-api-production.lean-lean.workers.dev
STAGE=https://trip-planner-api.lean-lean.workers.dev

# --- check-api-origin.sh:原始檔的環境設定
mkroot() { # 目錄:複製要檢查的三個檔案
  mkdir -p "$1/public"; cp .env.production .env.staging "$1/"; cp public/_headers "$1/public/_headers"
}
check() { sh scripts/check-api-origin.sh "$1"; }
# sed -i 改檔後必須真的有變(.bak 是原檔),沒改到就記 FAIL,不讓恆真的 mutation 溜過去。
sedi() { sed -i.bak "$1" "$2"; if cmp -s "$2" "$2.bak"; then bad "mutation 沒有改到東西:$1 $2"; fi; }
mkroot "$work/ok"; expect_ok "目前的設定通過" check "$work/ok"

mkroot "$work/m1"; sedi "s#^VITE_API_BASE_URL=.*#VITE_API_BASE_URL=$STAGE#" "$work/m1/.env.production"
expect_fail "mutation:.env.production 改成 stage 網址" check "$work/m1"
mkroot "$work/m2"; sedi "s#^VITE_API_BASE_URL=.*#VITE_API_BASE_URL=$PROD#" "$work/m2/.env.staging"
expect_fail "mutation:.env.staging 改成 production 網址" check "$work/m2"
mkroot "$work/m3"; sedi "s#__API_ORIGIN__#$PROD#" "$work/m3/public/_headers"
expect_fail "mutation:_headers 寫死 api 網址" check "$work/m3"
mkroot "$work/m4"; sedi "s#__API_ORIGIN__#https://x.example#" "$work/m4/public/_headers"
expect_fail "mutation:_headers 沒有佔位符" check "$work/m4"
mkroot "$work/m5"; sedi '/^VITE_APP_ENVIRONMENT=/d' "$work/m5/.env.staging"
expect_fail "mutation:.env.staging 沒有 VITE_APP_ENVIRONMENT=staging" check "$work/m5"
mkroot "$work/m6"; printf 'VITE_APP_ENVIRONMENT=staging\n' >> "$work/m6/.env.production"
expect_fail "mutation:.env.production 帶 staging 環境值" check "$work/m6"

# --- scan-dist.sh:建好的 dist
mkdist() { # 目錄 mode api
  mkdir -p "$1/assets"
  node -e 'import("./scripts/render-headers.mjs").then(m=>process.stdout.write(m.renderHeaders(require("fs").readFileSync("public/_headers","utf8"),process.argv[1],process.argv[2])))' "$3" "$2" > "$1/_headers"
  printf '{"version":"1.0.0","environment":"%s","commit":"abc"}\n' "$2" > "$1/version.json"
  echo '<html></html>' > "$1/index.html"; echo "fetch('$3/x')" > "$1/assets/a.js"
  if [ "$2" = production ]; then echo "'https://x@$SENTRY/1'" > "$1/assets/sentry.js"; fi
  echo "'$MAPS_KEY'" > "$1/assets/maps.js"
}
SENTRY="$(grep -oE '[a-z0-9]+\.ingest\.[a-z0-9.]*sentry\.io' public/_headers | head -1)"
MAPS_KEY="AIza$(printf '%035d' 0)"
scan() { sh scripts/scan-dist.sh "$1" "$2"; }
mkdist "$work/dp" production "$PROD"; expect_ok "production dist 通過" scan production "$work/dp"
mkdist "$work/ds" staging "$STAGE"; expect_ok "staging dist 通過" scan staging "$work/ds"
expect_fail "staging 的 dist 不能當 production 部署" scan production "$work/ds"
expect_fail "production 的 dist 不能當 stage 部署" scan staging "$work/dp"

mkdist "$work/p1" production "$PROD"; echo "fetch('$STAGE/x')" > "$work/p1/assets/a.js"
expect_fail "mutation:production 的 JS 含 stage api 網址" scan production "$work/p1"
mkdist "$work/p2" production "$PROD"; echo 'https://staging.trip-planner-dby.pages.dev' > "$work/p2/index.html"
expect_fail "mutation:production 含 staging 別名網址" scan production "$work/p2"
mkdist "$work/p3" production "$PROD"; echo "__API_ORIGIN__" >> "$work/p3/_headers"
expect_fail "mutation:殘留佔位符" scan production "$work/p3"
mkdist "$work/p4" production "$PROD"; rm "$work/p4/version.json"
expect_fail "mutation:沒有 version.json" scan production "$work/p4"
mkdist "$work/p5" production "$PROD"; sedi 's/"production"/"staging"/' "$work/p5/version.json"
expect_fail "mutation:version.json 環境不符" scan production "$work/p5"
mkdist "$work/p6" production "$PROD"; rm "$work/p6/_headers"
expect_fail "mutation:沒有 _headers" scan production "$work/p6"
mkdist "$work/s1" staging "$STAGE"; echo "$PROD" > "$work/s1/assets/a.js"
expect_fail "mutation:stage 的 JS 含 production api 網址" scan staging "$work/s1"
mkdist "$work/s3" staging "$STAGE"; echo "const u='$PROD/mcp'; fetch('$STAGE/x')" > "$work/s3/assets/a.js"
expect_fail "mutation:stage 產物連顯示用的 production MCP 網址也不行(沒有例外)" scan staging "$work/s3"
mkdist "$work/p7" production "$PROD"; echo "const u='$STAGE/mcp'; fetch('$PROD/x')" > "$work/p7/assets/a.js"
expect_fail "mutation:production 含 stage 的 /mcp 也不行(沒有例外)" scan production "$work/p7"
mkdist "$work/p8" production "$PROD"; echo "console.log(1)" > "$work/p8/assets/a.js"
expect_fail "mutation:JS bundle 沒有本環境的 api 網址(殘留環境變數蓋過 env 檔)" scan production "$work/p8"
mkdist "$work/s5" staging "$STAGE"; echo "console.log(1)" > "$work/s5/assets/a.js"
expect_fail "mutation:stage 的 JS bundle 沒有 stage api 網址" scan staging "$work/s5"
mkdist "$work/s2" staging "$PROD"
expect_fail "mutation:stage 的 _headers 連 production api" scan staging "$work/s2"
mkdist "$work/p9" production "$PROD"; rm "$work/p9/assets/sentry.js"
expect_fail "mutation:production 沒有 Sentry 回報網址" scan production "$work/p9"
mkdist "$work/s6" staging "$STAGE"; echo "'https://x@$SENTRY/1'" > "$work/s6/assets/sentry.js"
expect_fail "mutation:stage 的 JS 含正式 Sentry 主機" scan staging "$work/s6"
mkdist "$work/s7" staging "$STAGE"; sed "s#__API_ORIGIN__#$STAGE#g" public/_headers > "$work/s7/_headers"
expect_fail "mutation:stage 的 _headers 還有 report-to" scan staging "$work/s7"
mkdist "$work/p10" production "$PROD"; rm "$work/p10/assets/maps.js"
expect_fail "mutation:production 沒有 Google Maps 金鑰" scan production "$work/p10"
mkdist "$work/s8" staging "$STAGE"; rm "$work/s8/assets/maps.js"
expect_fail "mutation:stage 沒有 Google Maps 金鑰" scan staging "$work/s8"
expect_fail "未知的環境名稱" scan other "$work/dp"
exit "$fail"
