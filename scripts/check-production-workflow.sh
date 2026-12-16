#!/bin/sh
# 守住 production 部署 workflow 的結構(#1825,照 purrdr.ios 的 check-production-workflow.sh);CI 的 release-guards 與本機都能跑。
# 用法:scripts/check-production-workflow.sh [workflow 路徑]
# 這些都是「少了就會讓未驗證或 stage 的產物上線」的條件。
set -eu
cd "$(dirname "$0")/.."
file="${1:-.github/workflows/deploy-production.yml}"
fail=0
need() { # 說明 pattern
  if ! grep -qE -- "$2" "$file"; then echo "$file 缺少:$1" >&2; fail=1; fi
}
forbid() { # 說明 pattern
  if grep -qE -- "$2" "$file"; then echo "$file 不可以有:$1" >&2; fail=1; fi
}

# 觸發:只有手動,而且只能在 master。
need "workflow_dispatch 手動觸發" '^  workflow_dispatch:'
forbid "push／pull_request／schedule 等自動觸發" '^  (push|pull_request|pull_request_target|schedule|workflow_run|workflow_call):'
masters="$(grep -cE "github\.ref == 'refs/heads/master'" "$file" || true)"
if [ "$masters" -lt 2 ]; then
  echo "$file:build、deploy 兩個 job 都要限 master(只找到 $masters 處)" >&2
  fail=1
fi
need "第一個 job 明確擋下非 master 觸發" '\[ "\$GITHUB_REF" != "refs/heads/master" \]'
guard_line="$(grep -nE '"\$GITHUB_REF" != "refs/heads/master"' "$file" | head -1 | cut -d: -f1 || true)"
checkout_line="$(grep -nE 'actions/checkout@' "$file" | head -1 | cut -d: -f1 || true)"
if [ -z "$guard_line" ] || [ -z "$checkout_line" ] || [ "$guard_line" -ge "$checkout_line" ]; then
  echo "$file:非 master 的擋下步驟要排在第一個 job 的 checkout 之前" >&2
  fail=1
fi
forbid "preflight 靜默略過(用 if: 限 master 會讓非 master 觸發的 workflow 顯示成功)" "^    if: github\\.ref == 'refs/heads/master'"
sh scripts/check-deploy-common.sh "$file" deploy-production deploy-staging || fail=1

# preflight、掃描、環境隔離。
need "發版前檢查" 'scripts/production-preflight\.sh'
need "build 等 preflight 與 CI 確認" 'needs: \[preflight, check, test\]'
need "deploy 等 build" 'needs: \[preflight, build\]'
need "掃描產物是 production 產物(不含 stage 網址)" 'scripts/scan-dist\.sh production dist'
forbid "stage 掃描" 'scan-dist\.sh staging'
need "以 production 模式 build" 'run: npm run build$'
forbid "stage 模式 build" 'build:staging|--mode[ =]staging'
need "部署到 production 分支" '--branch=master'
forbid "部署到 staging 分支" '--branch=staging'
forbid "stage api 網址" 'trip-planner-api\.lean-lean'
forbid "staging 別名網址" 'https://staging\.|staging\.\$\{'
need "environment production" 'environment: production$'
forbid "environment staging" 'environment: staging'

# CI 已通過要以 PR head 查(purrdr #1177):ci.yml 只在 pull_request 觸發,記的 head_sha 是 PR head,不是合併 commit。
need "取合併 commit 的第二個 parent(PR head)" 'parents\[1\]\.sha'
need "查 pull_request 事件的 ci.yml 成功 run" 'head_sha=\$head&event=pull_request&status=success'
forbid "用合併 commit 的 SHA 查 CI" 'head_sha=\$SHA'
need "CI 未通過時仍跑 CI 的退路" "needs\\.check\\.outputs\\.tested != 'true'"

# 上傳逾時重試與重跑沿用 dist。
need "部署經逾時重試" '^          deploy_with_retry$'
forbid "不經重試的部署" '^ +npx wrangler pages deploy'
need "重跑時取回先前的 dist" 'gh run download'
need "部署時取回 build 好的 dist" 'actions/download-artifact@'
need "有沿用 dist 時略過 build" "steps\\.reuse\\.outputs\\.reused != 'true'"
need "保存 dist 供重跑" 'dist-production-\$\{\{ github\.run_id \}\}'
need "上傳 dist artifact" 'actions/upload-artifact@'

# 事後檢查與 Release。
need "事後檢查環境值是 production" '= "production" \]'
need "檢查 production api 健康" '/api/health'
need "建立 GitHub Release" 'gh release create'
need "Release 說明取自 CHANGELOG" 'scripts/changelog-section\.sh'
need "Release 以部署的 commit 為目標" '--target "\$GITHUB_SHA"'
need "Release 等事後檢查通過" 'needs: \[preflight, verify\]'

# 掃描必須在部署之前。
scan_line="$(grep -nE 'scripts/scan-dist\.sh production dist' "$file" | head -1 | cut -d: -f1 || true)"
deploy_line="$(grep -nE 'wrangler pages deploy' "$file" | head -1 | cut -d: -f1 || true)"
if [ -z "$scan_line" ] || [ -z "$deploy_line" ] || [ "$scan_line" -ge "$deploy_line" ]; then
  echo "$file:production 掃描要排在 wrangler pages deploy 之前" >&2
  fail=1
fi
exit "$fail"
