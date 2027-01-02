#!/usr/bin/env ruby
# CI workflow 的必要項,在 YAML 語法樹上判斷。用法:ruby scripts/workflow-spec-ci.rb [workflow]
# 守的是「一台 runner 依序跑」與「只有真的跑完完整驗證才留下紀錄」;紀錄怎麼判讀見 scripts/full-ci-evidence.sh。
# 沒有套用共用的 workflow-guards.rb:它要求 cancel-in-progress: false、且只允許固定幾種 if,是給部署用的;CI 需要的在這裡列。
require_relative "workflow_requirements"
w = WF.new(ARGV[0] || ".github/workflows/ci.yml")

NOT_REUSED = "steps.scope.outputs.scope != 'reuse'"
FULL_ONLY = "steps.scope.outputs.scope != 'reuse' && steps.scope.outputs.scope != 'fast'"
# 只提醒契約副本落後,會連外網,所以另外要求時限。
API_CONTRACT_NOTICE = "sh scripts/check-api-contract.sh openapi contracts/openapi.json"
# 每個驗證步驟的指令與執行條件;依這個順序跑,前面失敗就停。
CHECKS = [
  ["npm ci", NOT_REUSED],
  ["sh scripts/check-ci-workflow.sh\nsh scripts/check-staging-workflow.sh\nsh scripts/check-production-workflow.sh\nsh scripts/check-api-origin.sh", NOT_REUSED],
  ["npm run check:api-contract", NOT_REUSED],
  [API_CONTRACT_NOTICE, NOT_REUSED],
  ["npm run check:split-core", NOT_REUSED],
  ["npx tsc --noEmit", NOT_REUSED],
  ["npx tsc --noEmit -p tsconfig.functions.json", NOT_REUSED],
  ["npm run lint", NOT_REUSED],
  ["npm test", NOT_REUSED],
  [%w[beta-version changelog-section preflight api-origin api-contract full-ci-evidence retry-on-timeout ci-workflow staging-workflow production-workflow workflow-guard-commands-json].map { |t| "sh scripts/tests/#{t}-test.sh" }.join("\n"), FULL_ONLY],
  ["npm run build", FULL_ONLY],
  ["node scripts/verify-sw.js", FULL_ONLY],
  ["bash scripts/bundle-size-check.sh", FULL_ONLY],
  ["VITE_GOOGLE_MAPS_BROWSER_KEY=\"AIza$(printf '%035d' 0)\" npm run build:staging\nsh scripts/scan-dist.sh staging dist", FULL_ONLY],
  ["npx playwright install --with-deps chromium webkit", FULL_ONLY],
  ["npx playwright test --project=chromium --project=mobile-safari", FULL_ONLY],
  ["npx playwright test -c playwright.hig.config.js --project=chromium", FULL_ONLY],
  ["npx playwright test -c playwright.newapi.config.js", FULL_ONLY],
  ["npx playwright test -c playwright.offline.config.js", FULL_ONLY],
].freeze

on = w.triggers
if on.is_a?(Hash) && on.keys.sort == %w[pull_request push workflow_call]
  w.fail("pull_request 必須是 master 的 opened、synchronize、reopened、ready_for_review(草稿轉為可審查要重跑)") unless on["pull_request"] == { "branches" => ["master"], "types" => %w[opened synchronize reopened ready_for_review] }
  w.fail("push 必須剛好是 master,不可用 paths 略過") unless on["push"] == { "branches" => ["master"] }
else
  w.fail("觸發必須剛好是 pull_request、push、workflow_call")
end
w.fail("只能有一個 job:ci(一台 runner 依序跑)") unless w.doc["jobs"].keys == ["ci"]
job = w.job("ci") || {}
%w[defaults env].each { |k| w.fail("不可以有 #{k}(會改掉每一步的執行方式)") if w.doc.key?(k) }
w.fail("concurrency 必須是:PR 同一個 ref 只留最新,其他每次各自成組、不取消") unless w.doc["concurrency"] == {
  "group" => "ci-${{ github.workflow }}-${{ github.event_name == 'pull_request' && github.ref || github.run_id }}",
  "cancel-in-progress" => "${{ github.event_name == 'pull_request' }}"
}
(job.keys - %w[runs-on timeout-minutes permissions steps]).each { |k| w.fail("jobs.ci 不可以有 #{k}") }
w.fail("權限必須剛好是 contents: read 與 actions: read") unless job["permissions"] == { "contents" => "read", "actions" => "read" }

steps = w.steps("ci")
steps.each_with_index do |s, i|
  w.fail("jobs.ci.steps[#{i}] 不可以 continue-on-error") if s.key?("continue-on-error")
  w.fail("jobs.ci.steps[#{i}] 不可以指定 shell") if s.key?("shell")
end
w.fail("步驟只能是 checkout、決定範圍、setup-node、驗證項目與紀錄(目前 #{steps.size} 個)") unless steps.size == CHECKS.size + 4 && steps.any? { |s| s["uses"].to_s.start_with?("actions/setup-node@") }
checkout, ci = w.checkout_step("ci")
w.fail("checkout 不可以指定 ref、repository 或條件(驗證的必須是觸發的 commit)") unless checkout && checkout["if"].nil? && (checkout["with"] || {}).empty?

scope, si = w.step_where("ci") { |s| s["id"] == "scope" }
if scope
  w.fail("範圍必須由 scripts/ci-scope.sh 決定,並記下 checkout 的 tree") unless w.run_of(scope).lines.map(&:strip).reject(&:empty?) == [
    "set -euo pipefail", 'scope="$(scripts/ci-scope.sh)"', "tree=\"$(git rev-parse 'HEAD^{tree}')\"", 'echo "scope=$scope" >> "$GITHUB_OUTPUT"', 'echo "tree=$tree" >> "$GITHUB_OUTPUT"', 'echo "這次的驗證範圍:$scope(tree $tree)" | tee -a "$GITHUB_STEP_SUMMARY"'
  ]
  w.fail("範圍步驟不可以有條件") if scope.key?("if")
  w.fail("範圍步驟要帶事件、草稿狀態與 token") unless scope["env"] == { "GH_TOKEN" => "${{ github.token }}", "EVENT_NAME" => "${{ github.event_name }}", "PR_DRAFT" => "${{ github.event.pull_request.draft }}" }
else
  w.fail("缺少決定範圍的步驟(id: scope)")
end

at = CHECKS.map do |cmd, cond|
  s, i = w.step_where("ci") { |x| w.run_of(x).strip == cmd }
  w.fail("缺少步驟:#{cmd}") unless s
  w.fail("「#{cmd.lines.first.strip}」的條件必須是 #{cond}(目前 #{s["if"].inspect})") if s && s["if"] != cond
  if s
    limit = cmd == API_CONTRACT_NOTICE ? 1 : nil
    w.fail("「#{cmd.lines.first.strip}」的 timeout-minutes 必須是 #{limit.inspect}") unless s["timeout-minutes"] == limit
    (s.keys - %w[name if run env timeout-minutes]).each { |k| w.fail("「#{cmd.lines.first.strip}」不可以有 #{k}") }
    env = cmd.include?("bundle-size-check") ? { "THRESHOLD_KB" => 300 } : nil
    w.fail("「#{cmd.lines.first.strip}」的 env 必須是 #{env.inspect}") unless s["env"] == env
  end
  i
end.compact
w.fail("驗證步驟的順序被改動") unless at == at.sort && ci && si && ci < si && at.first.to_i > si

record, ri = w.step_where("ci") { |s| s["with"].is_a?(Hash) && s["with"]["name"].to_s.start_with?("full-ci-") }
if record
  w.fail("完整驗證的紀錄必須用 upload-artifact") unless record["uses"].to_s.start_with?("actions/upload-artifact@")
  w.fail("紀錄只能在完整驗證、前面全部成功後留下") unless record["if"] == "steps.scope.outputs.scope == 'full'"
  w.fail("紀錄名稱必須是 full-ci-<checkout 的 tree>") unless record["with"]["name"] == "full-ci-${{ steps.scope.outputs.tree }}"
  w.fail("紀錄必須是最後一步") unless ri == steps.size - 1
  w.fail("紀錄只能有一個") unless steps.count { |s| s["uses"].to_s.start_with?("actions/upload-artifact@") } == 1
else
  w.fail("缺少完整驗證的紀錄(full-ci-<tree>)")
end
w.done
