#!/usr/bin/env ruby
# production 部署 workflow 的 repo 專屬必要項(#1825),在 YAML 語法樹上判斷。用法:ruby scripts/workflow-spec-production.rb [workflow]
require_relative "workflow_requirements"
w = WF.new(ARGV[0] || ".github/workflows/deploy-production.yml")
master = /github\.ref == 'refs\/heads\/master'/

# 觸發:只有手動;只能 master(第一個 job 的第一步明確失敗,其餘 job 各自再限 master)。
on = w.triggers
w.fail("觸發只能是 workflow_dispatch(不可有 push、pull_request、schedule、workflow_run 等)") unless on.is_a?(Hash) && on.keys == ["workflow_dispatch"]
pre = w.job("preflight")
if pre
  w.fail("preflight 不可用 if 靜默略過(非 master 觸發要明確失敗)") if pre.key?("if")
  first = (pre["steps"] || [])[0] || {}
  w.fail("preflight 的第一步必須擋下非 master 觸發並 exit 1(排在 checkout 之前)") unless first["run"].to_s =~ /"\$GITHUB_REF" != "refs\/heads\/master"/ && first["run"].to_s =~ /exit 1/
  w.require_full_history("preflight")
  w.require_run("preflight", /scripts\/production-preflight\.sh/, "必須跑發版前檢查")
  w.fail("preflight 必須輸出 version") unless (pre["outputs"] || {}).key?("version")
end

# 環境隔離
w.forbid_run(/--branch[= ]\s*["']?(staging|preview)\b/, "production 不可部署到 staging 分支")
w.forbid_run(/build:staging|--mode[= ]\s*staging/, "production 不可用 stage 模式 build")
w.forbid_run(/scan-dist\.sh\s+staging/, "production 不可用 stage 掃描")
w.forbid_scalar(/trip-planner-api\.lean-lean\.workers\.dev/, "production workflow 不可含 stage api 網址")
w.forbid_scalar(%r{https://staging\.|staging\.\$\{}, "production workflow 不可含 staging 別名網址")

# CI 確認:只認 scripts/full-ci-evidence.sh 的「tested」(查 PR head、限事件、比對 tree 等規則由它的測試守)。
# 不可以自己查 ci.yml 的成功 run:草稿 PR 的快速檢查與主分支略過的執行也是 success。
w.require_needs("check", %w[preflight])
verdict, = w.step_where("check") { |s| s["id"] == "check" }
want = [
  "set -euo pipefail", 'evidence="$(scripts/full-ci-evidence.sh "$GITHUB_SHA")"', 'echo "完整驗證:$evidence"',
  'if [ "$evidence" = "pending" ]; then', 'echo "::error::這個版本的 CI 還在跑,等它結束後再觸發一次"', "exit 1", "fi",
  'if [ "$evidence" = "tested" ]; then tested=true; else tested=false; fi', 'echo "tested=$tested" >> "$GITHUB_OUTPUT"'
]
w.fail("check 的判斷必須剛好是:full-ci-evidence.sh 回 tested 才算通過、pending 就停") unless verdict && w.run_of(verdict).lines.map(&:strip).reject(&:empty?) == want
w.fail("check 的 tested 必須來自那個判斷") unless (w.job("check") || {})["outputs"] == { "tested" => "${{ steps.check.outputs.tested }}" }
w.fail("check 只能有 checkout 與判斷兩步") unless w.steps("check").size == 2 && w.checkout_step("check")
w.forbid_run(/workflows\/ci\.yml/, "不可以自己查 ci.yml 的 run 當作通過")
test = w.job("test")
if test
  w.fail("test 必須 uses ./.github/workflows/ci.yml") unless test["uses"] == "./.github/workflows/ci.yml"
  w.fail("test 只在 CI 未通過時跑(if: needs.check.outputs.tested != 'true')") unless test["if"].to_s == "needs.check.outputs.tested != 'true'"
  w.require_needs("test", %w[check])
  w.fail("test 必須給 ci.yml 需要的權限(contents: read、actions: read),否則整個 workflow 無法啟動") unless test["permissions"] == { "contents" => "read", "actions" => "read" }
end

# build:production 模式、掃描、保存
w.require_needs("build", %w[preflight check test])
w.require_job_if("build", master, "build 只在 master")
w.require_build_flow("build", mode: "production", build_cmd: "npm run build", artifact: "dist-production-${{ github.run_id }}")

# deploy:production 分支、重試、只在 master
w.require_needs("deploy", %w[preflight build])
w.require_job_if("deploy", master, "deploy 只在 master")
w.require_environment("deploy", "production")
w.require_download_then_deploy("deploy", "dist-production-${{ github.run_id }}")
w.require_retrying_deploy("deploy", "master")

# 事後檢查與 Release
w.require_needs("verify", %w[preflight deploy])
w.require_run("verify", /= "production" \]/, "事後檢查必須確認 /version.json 的環境值是 production")
w.require_run("verify", /\/api\/health/, "必須檢查 production api 健康")
w.require_needs("github-release", %w[preflight verify])
rel = w.job("github-release")
w.fail("github-release 需要 contents: write") if rel && (rel["permissions"] || {})["contents"] != "write"
w.require_run("github-release", /gh release create/, "必須建立 GitHub Release")
w.require_run("github-release", /--target "\$GITHUB_SHA"/, "Release 必須以部署的 commit 為目標")
w.require_run("github-release", /scripts\/changelog-section\.sh/, "Release 說明必須取自 CHANGELOG")
w.done
