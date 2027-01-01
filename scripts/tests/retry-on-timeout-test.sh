#!/bin/sh
# scripts/retry-on-timeout.sh 的測試:只對逾時重試、最多 1 次、間隔 30 秒。sh scripts/tests/retry-on-timeout-test.sh
set -u
script="$(cd "$(dirname "$0")/.." && pwd)/retry-on-timeout.sh"
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
eq() { if [ "$2" = "$3" ]; then pass "$1"; else bad "$1(預期 [$3],實得 [$2])"; fi; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
# 假 sleep 只記錄秒數;假指令前 FAILS 次印出 MSG 並以 7 結束,之後成功。
printf '#!/bin/sh\necho "$1" >> "$SLEPT"\n' > "$work/bin/sleep"
cat > "$work/bin/cmd" <<'SH'
#!/bin/sh
echo x >> "$COUNT"
if [ "$(wc -l < "$COUNT")" -le "$FAILS" ]; then echo "$MSG" >&2; exit 7; fi
echo "done:$*"
SH
chmod +x "$work/bin/sleep" "$work/bin/cmd"
PATH="$work/bin:$PATH"; export PATH COUNT="$work/count" SLEPT="$work/slept"
# 印出「結束碼 執行次數 等待秒數」
run() { : > "$COUNT"; : > "$SLEPT"; FAILS="$1" MSG="$2" sh "$script" cmd a "b c" > "$work/out" 2>&1; echo "$? $(wc -l < "$COUNT" | tr -d ' ') $(tr '\n' ',' < "$SLEPT")"; }

eq "成功:不重試" "$(run 0 x)" "0 1 "
eq "參數原樣傳給指令" "$(cat "$work/out")" "done:a b c"
for msg in "The request to Cloudflare's API timed out." 'connect ETIMEDOUT 104.16.0.1:443' 'UND_ERR_CONNECT_TIMEOUT' 'Received a malformed response. 504 Gateway Timeout' 'status code 524' 'Gateway Time-out'; do
  eq "逾時 1 次後成功:$msg" "$(run 1 "$msg")" "0 2 30,"
done
eq "一直逾時:只重試 1 次,保留原本的結束碼" "$(run 9 'request timed out')" "7 2 30,"
for msg in 'Authentication error [code: 10000]' 'Project not found [code: 8000007]' 'Error: Pages only supports files up to 25 MiB in size' 'status code 500' 'read ECONNRESET' 'uploaded 524 files' 'Invalid option: --timeout' 'wrote timeout-settings.js'; do
  eq "不是逾時:不重試:$msg" "$(run 9 "$msg")" "7 1 "
done
run 1 'request timed out' >/dev/null
if grep -q 'request timed out' "$work/out" && grep -q 'done:' "$work/out"; then pass "兩次的輸出都看得到"; else bad "兩次的輸出都看得到"; fi
exit "$fail"
