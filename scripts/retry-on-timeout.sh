#!/bin/sh
# 指令因為逾時失敗時,等 30 秒重試 1 次;其他錯誤(認證、設定、檔案太大…)直接失敗。
# 用法:scripts/retry-on-timeout.sh <指令...>
# 只能包可以安全重做的步驟(wrangler pages deploy)。做法同 trip-planner-api 的同名腳本,判斷範圍更窄。
set -u
out="$(mktemp)"; trap 'rm -f "$out"' EXIT
attempt=1
while :; do
  "$@" > "$out" 2>&1
  code=$?
  cat "$out"
  [ "$code" -ne 0 ] || exit 0
  if ! grep -qiE 'timed out|ETIMEDOUT|[A-Z]_TIMEOUT|gateway time-?out|(status( code)?|HTTP)[: ]+(408|504|522|524)([^0-9]|$)' "$out"; then
    echo "不是逾時,不重試" >&2
    exit "$code"
  fi
  if [ "$attempt" -ge 2 ]; then echo "重試後仍逾時" >&2; exit "$code"; fi
  echo "::warning::逾時,30 秒後重試" >&2
  sleep 30
  attempt=$((attempt + 1))
done
