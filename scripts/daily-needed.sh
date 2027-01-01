#!/bin/sh
# 每日排程這次要不要跑,stdout 印出 true 或 false;查不到一律 true。
# 用法:scripts/daily-needed.sh <自己的 workflow 檔名> [部署的 workflow 檔名]
#   只給自己:主分支還是上次成功時的 commit 就不跑
#   再給部署:上次成功開始之後沒有新的部署就不跑
# 環境變數:GITHUB_SHA、GITHUB_REPOSITORY
set -u
self="${1:?用法:scripts/daily-needed.sh <自己的 workflow 檔名> [部署的 workflow 檔名]}"
need() { echo true; exit 0; }
skip() { echo false; exit 0; }
latest() { gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$1/runs?branch=master&status=success&per_page=1" --jq ".workflow_runs[0].$2 // \"\""; }

if [ -z "${2:-}" ]; then
  last="$(latest "$self" head_sha)" || need
  if [ "$last" = "$GITHUB_SHA" ]; then skip; fi
  need
fi
last_start="$(latest "$self" created_at)" || need
deployed="$(latest "$2" updated_at)" || need
if [ -z "$last_start" ] || [ -z "$deployed" ]; then need; fi
# ISO 8601 UTC 字串的字典順序就是時間順序
if [ "$(printf '%s\n%s\n' "$deployed" "$last_start" | sort | tail -1)" = "$deployed" ]; then need; fi
skip
