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

# CI 確認(purrdr #1177:ci.yml 只在 pull_request 觸發,記的 head_sha 是 PR head,不是合併 commit)
w.require_needs("check", %w[preflight])
w.require_run("check", /parents\[1\]\.sha/, "必須取合併 commit 的第二個 parent(PR head)")
w.require_run("check", /head_sha=\$head&event=pull_request&status=success/, "必須查 pull_request 事件的 ci.yml 成功 run")
w.forbid_run(/head_sha=\$SHA/, "不可用合併 commit 的 SHA 查 CI")
test = w.job("test")
if test
  w.fail("test 必須 uses ./.github/workflows/ci.yml") unless test["uses"] == "./.github/workflows/ci.yml"
  w.fail("test 只在 CI 未通過時跑(if: needs.check.outputs.tested != 'true')") unless test["if"].to_s == "needs.check.outputs.tested != 'true'"
  w.require_needs("test", %w[check])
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
