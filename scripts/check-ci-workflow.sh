#!/bin/sh
# 守住 CI workflow 的結構:一台 runner 依序跑、草稿只跑快速檢查、完整驗證全部成功才留下紀錄。
# 用法:scripts/check-ci-workflow.sh [workflow 路徑]
set -eu
cd "$(dirname "$0")/.."
ruby scripts/workflow-spec-ci.rb "${1:-.github/workflows/ci.yml}"
