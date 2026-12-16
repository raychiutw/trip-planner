#!/bin/sh
# 守住 production 部署 workflow 的結構(#1825);CI 的 release-guards 與本機都能跑。
# 用法:scripts/check-production-workflow.sh [workflow 路徑]
# 兩層,都在 YAML 語法樹上判斷(不 grep 整份檔案,註解不算):
#   1. scripts/workflow-guards.rb:共同不變式(來源 purrdr.ios,四個 repo 同一份實作)——鎖 commit、不容錯、機密、concurrency、單一 YAML 文件
#   2. scripts/workflow-spec-production.rb:這支 workflow 的必要項與禁止項(觸發、環境隔離、build/掃描/保存順序、重試部署、事後檢查…)
set -eu
cd "$(dirname "$0")/.."
file="${1:-.github/workflows/deploy-production.yml}"
fail=0
ruby scripts/workflow-guards.rb "$file" --group deploy-production --allowed-if scripts/workflow-tolerated/production-if.tsv || fail=1
ruby scripts/workflow-spec-production.rb "$file" || fail=1
exit "$fail"
