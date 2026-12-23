#!/usr/bin/env ruby
# stage 部署 workflow 的 repo 專屬必要項(#1825),在 YAML 語法樹上判斷。用法:ruby scripts/workflow-spec-staging.rb [workflow]
require_relative "workflow_requirements"
w = WF.new(ARGV[0] || ".github/workflows/deploy-staging.yml")

# 觸發:只有合併進 master;沒有手動入口;只改文件不部署,忽略清單固定、不多不少。
on = w.triggers
w.fail("觸發只能是 push(不可有 workflow_dispatch、schedule、pull_request 等)") unless on.is_a?(Hash) && on.keys == ["push"]
push = on.is_a?(Hash) && on["push"].is_a?(Hash) ? on["push"] : {}
w.fail("push.branches 必須剛好是 [master]") unless push["branches"] == ["master"]
w.fail("push 不可有 paths(只允許 paths-ignore)") if push.key?("paths")
w.fail("push.paths-ignore 必須剛好是 '**/*.md'、'docs/**'(與 scripts/production-preflight.sh 同一份清單)") unless push["paths-ignore"] == ["**/*.md", "docs/**"]
w.fail("push 只能有 branches 與 paths-ignore") unless (push.keys - %w[branches paths-ignore]).empty?

# 環境隔離:stage 只部署到 staging 別名、用 stage 模式 build、不建 Release。
w.forbid_run(/gh\s+release\s+create/, "stage 不可建立 GitHub Release")
w.forbid_run(/--branch[= ]\s*["']?(master|main|production)\b/, "stage 不可部署到 production 分支")
w.forbid_run(/npm\s+run\s+build(?![:\w-])/, "stage 不可用 production 模式 build")
w.forbid_run(/scan-dist\.sh\s+production/, "stage 不可用 production 掃描")

# build job
w.require_run("build", /scripts\/beta-version\.sh HEAD/, "stage 版本號必須由 beta-version.sh 在建置時算出")
w.require_full_history("build")
build, = w.step_where("build") { |s| s["run"].to_s.strip == "npm run build:staging" }
w.fail("build job 缺少 run 剛好是 `npm run build:staging` 的步驟") unless build
if build
  w.fail("build:staging 必須帶 VITE_APP_VERSION: ${{ steps.version.outputs.version }}") unless (build["env"] || {})["VITE_APP_VERSION"] == "${{ steps.version.outputs.version }}"
end
w.require_build_flow("build", mode: "staging", build_cmd: "npm run build:staging", artifact: "dist-staging-${{ github.run_id }}")

# deploy job
w.require_needs("deploy", %w[build])
w.require_job_if("deploy", /github\.ref == 'refs\/heads\/master'/, "stage 部署只在 master")
w.require_environment("deploy", "staging")
w.require_download_then_deploy("deploy", "dist-staging-${{ github.run_id }}")
w.require_retrying_deploy("deploy", "staging")
w.require_run("deploy", /= "staging" \]/, "事後檢查必須確認 /version.json 的環境值是 staging")
w.require_run("deploy", /version\.json/, "事後檢查必須讀 /version.json")
w.require_run("deploy", /scripts\/staging-smoke\.sh/, "部署後必須檢查 Beta 登入鏈")
w.done
