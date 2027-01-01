#!/bin/sh
# ci.yml 這次要驗證多少,stdout 印出一個字:
#   fast   草稿 PR:只跑快速檢查
#   reuse  push 到主分支,而且同一份內容已在 PR 完整驗證過:不重跑
#   full   其他全部,包含直接 push、內容不同、查不到、正式部署呼叫
# 環境變數:EVENT_NAME、PR_DRAFT、GITHUB_SHA、GITHUB_REPOSITORY
set -u
if [ "$EVENT_NAME" = pull_request ] && [ "$PR_DRAFT" = "true" ]; then echo fast; exit 0; fi
if [ "$EVENT_NAME" = push ] && [ "$(sh "$(dirname "$0")/full-ci-evidence.sh" "$GITHUB_SHA")" = tested ]; then echo reuse; exit 0; fi
echo full
