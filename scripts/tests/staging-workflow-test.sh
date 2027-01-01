#!/bin/sh
# scripts/check-staging-workflow.sh 的守門測試(#1825)。每個 mutation 都要讓守門轉紅:sh scripts/tests/staging-workflow-test.sh
set -u
cd "$(dirname "$0")/../.."
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
expect_ok() { name="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$name"; else bad "$name(預期通過卻失敗)"; fi; }
expect_fail() { name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name(預期失敗卻通過)"; else pass "$name"; fi; }

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
wf=".github/workflows/deploy-staging.yml"
check() { sh scripts/check-staging-workflow.sh "$1"; }
guard_only() { ruby scripts/workflow-guards.rb "$1" --group deploy-staging --allowed-if scripts/workflow-tolerated/staging-if.tsv; }
expect_ok "目前的 stage workflow 通過" check "$wf"

. scripts/tests/mutation-helper.sh
mutate() { name="$1"; script="$2"; sed_mutation "mutation:$name" "$script" "$wf" "$work/m.yml" && expect_fail "mutation:$name" check "$work/m.yml"; }

# 共同的四條結構式不變式(移植自 purrdr.ios 的 mutation 清單)
HAS_CALL=0
REQ_RE='= "staging" \]'
REQ_TXT='= "staging" ]'
JOB_NOIF=build
sed 's/@ENV@/staging/g' scripts/tests/workflow-guard-mutations.sh > "$work/guard-mutations.sh"
. "$work/guard-mutations.sh"
workflow_guard_mutations

# 觸發
mutate "改成不在 master 觸發" 's/branches: \[master\]/branches: [develop]/'
mutate "加手動觸發" 's/^on:/on:\
  workflow_dispatch:/'
mutate "加 schedule 觸發" 's/^on:/on:\
  schedule:\
    - cron: "0 0 * * *"/'
mutate "加 pull_request 觸發" 's/^on:/on:\
  pull_request:/'
mutate "加 paths 篩選" 's/^    paths-ignore:/    paths:\
      - "src\/**"\
    paths-ignore:/'
mutate "忽略清單多一項" "s#      - 'docs/\*\*'#      - 'docs/**'\\
      - 'src/**'#"
mutate "忽略清單少一項" "/      - 'docs\/\*\*'/d"
mutate "忽略清單換掉一項" "s#'\*\*/\*.md'#'*.md'#"
mutate "拿掉忽略清單" '/paths-ignore:/,/docs/d'
# 環境隔離:實際指令改了、註解留著舊字串,也要紅(守門看語法樹,不 grep 整份檔案)
mutate "stage 部署到 master 分支" 's/--branch=staging/--branch=master/'
mutate "實際指令改成 --branch=main,註解仍留 --branch=staging" 's/--branch=staging/--branch=main/;$a\
          # --branch=staging'
mutate "加一個 production 部署" '$a\
          npx wrangler pages deploy dist --branch=master'
mutate "加 GitHub Release" '$a\
          gh release create v1'
mutate "build 改用 production 模式" 's/npm run build:staging/npm run build/'
mutate "build 指令改掉,註解留 npm run build:staging" 's/run: npm run build:staging/run: npm run build/;$a\
          # npm run build:staging'
mutate "掃描改成 production" 's/scan-dist\.sh staging/scan-dist.sh production/'
mutate "拿掉 stage 掃描" '/scan-dist\.sh/d'
mutate "拿掉 stage 掃描(註解留著)" 's/run: scripts\/scan-dist\.sh staging dist/run: echo skip # scripts\/scan-dist.sh staging dist/'
mutate "拿掉 environment staging" 's/environment: staging/environment: production/'
mutate "事後檢查不看環境值" 's/= "staging" \]/= "production" ]/'
# 版本號
mutate "拿掉 stage 版本號計算" 's/scripts\/beta-version\.sh HEAD/echo 1.0.0/'
mutate "沒把版本號帶進 build" '/VITE_APP_VERSION:/d'
mutate "checkout 沒取完整歷史" '/fetch-depth: 0/d'
mutate "checkout 沒取 tag" '/fetch-tags: true/d'
# 重試與沿用
mutate "拿掉逾時重試的包裝" 's/scripts\/retry-on-timeout\.sh npx/npx/'
mutate "重試包裝只剩註解" 's/scripts\/retry-on-timeout\.sh npx\(.*\)/npx\1 # scripts\/retry-on-timeout.sh/'
mutate "外面再包一層重試" 's/^          scripts\/retry-on-timeout\.sh npx/          for i in 1 2 3; do sleep 60; done\
&/'
mutate "部署兩次" 's/^          scripts\/retry-on-timeout\.sh npx.*/&\
&/'
mutate "拿掉部署時取回 dist" 's/actions\/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2/actions\/noop@x/'
mutate "拿掉重跑時沿用先前的 dist" 's/gh run download/gh run noop/'
mutate "重跑沿用不限 run_attempt" "s/if: github.run_attempt != '1'/if: true/"
mutate "沿用 dist 時仍重新 build" "s/steps\.reuse\.outputs\.reused != 'true'/true/"
mutate "不保存 dist" 's/dist-staging-\${{ github.run_id }}/x/'
mutate "不保存 dist(拿掉上傳)" 's/actions\/upload-artifact@[0-9a-f]*/actions\/noop@x/'
# 掃描要在保存與部署之前:把掃描步驟搬到 upload-artifact 之後
ruby -ryaml -e '
  y = YAML.safe_load(File.read(ARGV[0])); s = y["jobs"]["build"]["steps"]
  i = s.index { |x| x["run"].to_s.include?("scan-dist.sh") }; scan = s.delete_at(i); s << scan
  File.write(ARGV[1], YAML.dump(y))' "$wf" "$work/late.yml"
expect_fail "mutation:掃描排在保存 dist 之後" check "$work/late.yml"

# 反向:正式 workflow 不能被 stage 守門誤判通過。
expect_fail "正式 workflow 不是 stage workflow" check .github/workflows/deploy-production.yml
exit "$fail"
