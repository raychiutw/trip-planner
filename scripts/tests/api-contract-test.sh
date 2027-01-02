#!/bin/sh
# scripts/check-api-contract.sh 的測試:用 file:// 換掉正式環境的契約,不連外網。sh scripts/tests/api-contract-test.sh
set -u
cd "$(dirname "$0")/../.."
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
copy="$work/copy.json"
cat > "$copy" <<'JSON'
{"info":{"version":"1.0.0"},"paths":{
  "/api/a":{"get":{"summary":"讀","responses":{"200":{"description":"好"}}}},
  "/api/b":{"parameters":[],"post":{"responses":{"200":{"description":"好"}}}}},
 "components":{"schemas":{"A":{"properties":{"description":{"type":"string"}}}}}}
JSON
live() { jq "$1" "$copy" > "$work/live.json"; }

# $1:名稱;$2:預期的整行輸出(CI 格式);$3:來源;$4:副本。輸出要完全相同、以 0 結束、summary 有同一句話。
check() {
  : > "$work/summary"
  out="$(GITHUB_ACTIONS=true GITHUB_STEP_SUMMARY="$work/summary" API_CONTRACT_URL="$3" sh scripts/check-api-contract.sh openapi "$4" 2>&1)"; code=$?
  if [ "$code" != 0 ]; then bad "$1(結束碼 ${code}:$out)"
  elif [ "$out" != "$2" ]; then bad "$1(預期 [$2],實得 [$out])"
  elif ! grep -qxF "${out#::*::}" "$work/summary"; then bad "$1(summary 沒有同一句話)"
  else pass "$1"; fi
}
W='::warning title=API 契約::'
N='::notice title=API 契約::'
LATEST='API 契約是最新的:內容與正式版'
same="file://$work/live.json"

live '.'; check "相同:最新" "$LATEST 1.0.0 相同(副本取自 1.0.0)。" "$same" "$copy"
live '.info.version = "1.1.0"'; check "只差版號:最新" "$LATEST 1.1.0 相同(副本取自 1.0.0)。" "$same" "$copy"
live '.info.version = "1.1.0" | .paths["/api/a"].get.summary = "改" | .paths["/api/a"].get.responses["200"].description = "改"'
check "只差說明文字:notice" "${N}API 契約只有說明文字不同:副本取自 1.0.0,正式版是 1.1.0。" "$same" "$copy"
live '.paths["/api/c"] = {"put": {}}'
check "多端點:列出新增" "${W}API 契約過期:副本取自 1.0.0,正式版是 1.0.0;新增:PUT /api/c。請更新副本。" "$same" "$copy"
live 'del(.paths["/api/b"])'
check "少端點:列出已退役" "${W}API 契約過期:副本取自 1.0.0,正式版是 1.0.0;已退役:POST /api/b。請更新副本。" "$same" "$copy"
CHANGED="${W}API 契約過期:副本取自 1.0.0,正式版是 1.0.0;端點相同,但欄位或回應不同。請更新副本。"
live '.paths["/api/a"].get.responses["409"] = {"description": "衝突"}'; check "只多一種回應:過期" "$CHANGED" "$same" "$copy"
live 'del(.components.schemas.A.properties.description)'; check "名為 description 的欄位不算說明文字" "$CHANGED" "$same" "$copy"

UNREADABLE="${W}無法確認 API 契約有沒有過期:正式環境的回應不是看得懂的契約。"
echo '<!doctype html>' > "$work/live.json"; check "來源是 HTML:無法確認" "$UNREADABLE" "$same" "$copy"
live '.paths = {}'; check "來源沒有端點:無法確認" "$UNREADABLE" "$same" "$copy"
check "連不到:無法確認" "${W}無法確認 API 契約有沒有過期:連不到正式環境的 /openapi.json。" "file://$work/none.json" "$copy"
live '.'; check "副本不存在:無法確認" "${W}無法確認 API 契約有沒有過期:讀不懂副本 $work/none.json。" "$same" "$work/none.json"

# 本機執行:不印 GitHub 的標記,沒有 summary 也能跑。
live 'del(.paths["/api/b"])'
out="$(unset GITHUB_ACTIONS GITHUB_STEP_SUMMARY; API_CONTRACT_URL="$same" sh scripts/check-api-contract.sh openapi "$copy" 2>&1)"
case "$out" in "API 契約過期:"*) pass "本機執行:一般文字" ;; *) bad "本機執行:一般文字(實得 [$out])" ;; esac
exit "$fail"
