#!/bin/sh
# 守住 stage 部署 workflow 的結構(#1825,照 purrdr.ios 的 check-beta-workflow.sh);CI 的 release-guards 與本機都能跑。
# 用法:scripts/check-staging-workflow.sh [workflow 路徑]
# 這些都是「少了就會讓 stage 與正式混在一起」的條件。
set -eu
cd "$(dirname "$0")/.."
file="${1:-.github/workflows/deploy-staging.yml}"
fail=0
need() { # 說明 pattern
  if ! grep -qE -- "$2" "$file"; then echo "$file 缺少:$1" >&2; fail=1; fi
}
forbid() { # 說明 pattern
  if grep -qE -- "$2" "$file"; then echo "$file 不可以有:$1" >&2; fail=1; fi
}

# 觸發:只有合併進 master;沒有手動入口;只改文件不部署(忽略清單固定、不多不少)。
need "合併進 master 自動觸發" '^    branches: \[master\]'
forbid "手動、排程、PR 等其他觸發(stage 沒有手動入口,重新部署用 Re-run)" '^  (workflow_dispatch|schedule|pull_request|pull_request_target|workflow_run|workflow_call):'
forbid "paths 篩選(只允許 paths-ignore)" '^    paths:'
actual="$(awk '/^    paths-ignore:/ { on = 1; next } on && /^      - / { print; next } on { exit }' "$file")"
expected="      - '**/*.md'
      - 'docs/**'"
if [ "$actual" != "$expected" ]; then
  echo "$file 的 paths-ignore 必須剛好是 '**/*.md' 與 'docs/**'(與 scripts/production-preflight.sh 的 effective_commit 同一份清單)" >&2
  fail=1
fi

# 環境隔離:stage 只部署到 staging 別名,用 stage 模式 build,不建 Release。
need "部署到 staging 別名" '--branch=staging'
forbid "部署到 production 分支" '--branch=(master|main|production)'
forbid "建立 GitHub Release" 'gh release create'
need "以 stage 模式 build" 'run: npm run build:staging$'
forbid "production 模式 build" 'npm run build( |$)'
need "掃描產物是 stage 產物" 'scripts/scan-dist\.sh staging dist'
forbid "production 掃描" 'scan-dist\.sh production'
need "environment staging" 'environment: staging$'
forbid "environment production" 'environment: production'
need "事後檢查環境值是 staging" '= "staging" \]'

# 版本號:建置時由 beta-version.sh 算出,以 VITE_APP_VERSION 注入,不改 package.json。
need "stage 版本號由 beta-version.sh 在建置時算出" 'scripts/beta-version\.sh HEAD'
need "版本號帶進 build" 'VITE_APP_VERSION: \$\{\{ steps\.version\.outputs\.version \}\}'
need "checkout 取完整歷史(算 tag 之後的次數)" 'fetch-depth: 0'
need "checkout 取 tag" 'fetch-tags: true'
forbid "改寫 package.json 的版本" 'npm version|sed -i[^#]*package\.json'

# 上傳逾時重試與重跑沿用 dist。
need "部署經逾時重試" '^          deploy_with_retry$'
forbid "不經重試的部署" '^ +npx wrangler pages deploy'
need "重跑時取回先前的 dist" 'gh run download'
need "部署時取回 build 好的 dist" 'actions/download-artifact@'
need "有沿用 dist 時略過 build" "steps\\.reuse\\.outputs\\.reused != 'true'"
need "保存 dist 供重跑" 'dist-staging-\$\{\{ github\.run_id \}\}'
need "上傳 dist artifact" 'actions/upload-artifact@'

sh scripts/check-deploy-common.sh "$file" deploy-staging deploy-production || fail=1

# 掃描必須在部署之前。
scan_line="$(grep -nE 'scripts/scan-dist\.sh staging dist' "$file" | head -1 | cut -d: -f1 || true)"
deploy_line="$(grep -nE 'wrangler pages deploy' "$file" | head -1 | cut -d: -f1 || true)"
if [ -z "$scan_line" ] || [ -z "$deploy_line" ] || [ "$scan_line" -ge "$deploy_line" ]; then
  echo "$file:stage 掃描要排在 wrangler pages deploy 之前" >&2
  fail=1
fi
exit "$fail"
