#!/bin/sh
# scripts/check-production-workflow.sh 的守門測試(#1825)。每個 mutation 都要讓守門轉紅:sh scripts/tests/production-workflow-test.sh
set -u
cd "$(dirname "$0")/../.."
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
expect_ok() { name="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$name"; else bad "$name(預期通過卻失敗)"; fi; }
expect_fail() { name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name(預期失敗卻通過)"; else pass "$name"; fi; }

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
wf=".github/workflows/deploy-production.yml"
check() { sh scripts/check-production-workflow.sh "$1"; }
guard_only() { ruby scripts/workflow-guards.rb "$1" --group deploy-production --allowed-if scripts/workflow-tolerated/production-if.tsv; }
expect_ok "目前的 production workflow 通過" check "$wf"

. scripts/tests/mutation-helper.sh
mutate() { name="$1"; script="$2"; sed_mutation "mutation:$name" "$script" "$wf" "$work/m.yml" && expect_fail "mutation:$name" check "$work/m.yml"; }

# 共同的四條結構式不變式(移植自 purrdr.ios 的 mutation 清單)
HAS_CALL=1
REQ_RE='gh release create'
REQ_TXT='gh release create'
JOB_NOIF=preflight
sed 's/@ENV@/production/g' scripts/tests/workflow-guard-mutations.sh > "$work/guard-mutations.sh"
. "$work/guard-mutations.sh"
workflow_guard_mutations

# 觸發:只有手動、只能 master
mutate "拿掉手動觸發" 's/^  workflow_dispatch:/  workflow_call:/'
mutate "加 push 觸發" 's/^  workflow_dispatch:/  push:\
  workflow_dispatch:/'
mutate "加 schedule 觸發" 's/^  workflow_dispatch:/  schedule:\
  workflow_dispatch:/'
mutate "加 workflow_run 觸發" 's/^  workflow_dispatch:/  workflow_run:\
  workflow_dispatch:/'
mutate "加 pull_request 觸發" 's/^  workflow_dispatch:/  pull_request:\
  workflow_dispatch:/'
mutate "拿掉 build 與 deploy 限 master 的條件" "s/github\.ref == 'refs\/heads\/master'/true/g"
mutate "preflight 靜默略過非 master(用 if)" "s/^    name: 發版前檢查/&\\
    if: github.ref == 'refs\/heads\/master'/"
mutate "拿掉非 master 的明確失敗" '/\[ "\$GITHUB_REF" != "refs\/heads\/master" \]/,/^          fi$/d'
# preflight 與掃描
mutate "拿掉 preflight" 's/scripts\/production-preflight\.sh/echo skip/'
mutate "preflight 只剩註解" 's/run: scripts\/production-preflight\.sh "\$GITHUB_SHA"/run: echo skip # scripts\/production-preflight.sh/'
mutate "build 不等 preflight" 's/needs: \[preflight, check, test\]/needs: [check, test]/'
mutate "拿掉 production 掃描" '/scan-dist\.sh production/d'
mutate "拿掉 production 掃描(註解留著)" 's/run: scripts\/scan-dist\.sh production dist/run: echo skip # scripts\/scan-dist.sh production dist/'
mutate "掃描改成 staging" 's/scan-dist\.sh production/scan-dist.sh staging/'
ruby -ryaml -e '
  y = YAML.safe_load(File.read(ARGV[0])); s = y["jobs"]["build"]["steps"]
  i = s.index { |x| x["run"].to_s.include?("scan-dist.sh") }; scan = s.delete_at(i); s << scan
  File.write(ARGV[1], YAML.dump(y))' "$wf" "$work/late.yml"
expect_fail "mutation:掃描排在保存 dist 之後" check "$work/late.yml"
# 環境隔離:實際指令改了、註解留著舊字串也要紅
mutate "部署到 staging 分支" 's/--branch=master/--branch=staging/'
mutate "實際指令改成 --branch=main,註解仍留 --branch=master" 's/--branch=master/--branch=main/;$a\
          # --branch=master'
mutate "拿掉 --branch=master" 's/ --branch=master//'
mutate "build 用 stage 模式" 's/run: npm run build$/run: npm run build:staging/'
mutate "build 帶 --mode staging" 's/run: npm run build$/run: npm run build -- --mode staging/'
mutate "含 stage api 網址" '$a\
          echo https://trip-planner-api.lean-lean.workers.dev'
mutate "含 staging 別名網址" '$a\
          echo https://staging.example.pages.dev'
mutate "拿掉 environment production" 's/environment: production/environment: staging/'
# CI 確認:只認「這份內容已完整驗證」
mutate "不查紀錄,一律當作測過" 's/evidence="$(scripts\/full-ci-evidence\.sh "\$GITHUB_SHA")"/evidence=tested/'
mutate "沒有紀錄也放行" 's/tested=true; else tested=false/tested=true; else tested=true/'
mutate "CI 還在跑也放行" 's/if \[ "\$evidence" = "tested" \]/if [ "$evidence" != "untested" ]/'
mutate "CI 還在跑不停下來" 's/"\$evidence" = "pending"/"$evidence" = "x"/'
mutate "改查 ci.yml 的成功 run(草稿的快速檢查也會成功)" 's/evidence="$(scripts\/full-ci-evidence\.sh "\$GITHUB_SHA")"/evidence="$(gh api "repos\/$GITHUB_REPOSITORY\/actions\/workflows\/ci.yml\/runs?status=success" --jq .total_count)"/'
mutate "tested 輸出寫死" 's/tested: \${{ steps.check.outputs.tested }}/tested: true/'
mutate "查別的 commit" 's/full-ci-evidence\.sh "\$GITHUB_SHA"/full-ci-evidence.sh HEAD~1/'
mutate "沒給 ci.yml 需要的權限" '/^  test:/,/uses:/{/actions: read/d;}'
mutate "CI 未通過時不再重跑(拿掉退路)" "s/needs\.check\.outputs\.tested != 'true'/false/"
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
mutate "不保存 dist" 's/dist-production-\${{ github.run_id }}/x/'
mutate "不保存 dist(拿掉上傳)" 's/actions\/upload-artifact@[0-9a-f]*/actions\/noop@x/'
# 事後檢查與 Release
mutate "事後檢查不看環境值" 's/= "production" \]/= "staging" ]/'
mutate "拿掉 production api 健康檢查" 's/\/api\/health/\/index.html/'
mutate "拿掉建立 Release" 's/gh release create/echo skip/'
mutate "建立 Release 只剩註解" 's/gh release create "\$TAG" \\/echo skip # gh release create \\/'
mutate "Release 不取自 CHANGELOG" 's/scripts\/changelog-section\.sh/echo/'
mutate "Release 不以部署的 commit 為目標" 's/--target "\$GITHUB_SHA"/--target master/'
mutate "Release 不等事後檢查" 's/needs: \[preflight, verify\]/needs: [preflight]/'
mutate "deploy 不等 build" 's/needs: \[preflight, build\]/needs: [preflight]/'

# 反向:stage workflow 不能被 production 守門誤判通過。
expect_fail "stage workflow 不是 production workflow" check .github/workflows/deploy-staging.yml
exit "$fail"
