#!/bin/sh
# scripts/check-ci-workflow.sh 的守門測試。每個 mutation 都要讓守門轉紅:sh scripts/tests/ci-workflow-test.sh
set -u
cd "$(dirname "$0")/../.."
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
expect_ok() { name="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$name"; else bad "$name(預期通過卻失敗)"; fi; }
expect_fail() { name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name(預期失敗卻通過)"; else pass "$name"; fi; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
wf=".github/workflows/ci.yml"
check() { sh scripts/check-ci-workflow.sh "$1"; }
. scripts/tests/mutation-helper.sh
mutate() { name="$1"; sed_mutation "mutation:$name" "$2" "$wf" "$work/m.yml" && expect_fail "mutation:$name" check "$work/m.yml"; }

expect_ok "目前的 CI workflow 通過" check "$wf"
# 紀錄:沒跑完整驗證就不能留下
mutate "快速檢查也留下紀錄" "s/scope == 'full'/scope != 'reuse'/"
mutate "失敗也留下紀錄" "s/if: steps.scope.outputs.scope == 'full'/if: always() \&\& steps.scope.outputs.scope == 'full'/"
mutate "紀錄不帶 tree" 's/name: full-ci-\${{ steps.scope.outputs.tree }}/name: full-ci-${{ github.sha }}/'
mutate "不留紀錄" '/name: 記下/,$d'
ruby -ryaml -e '
  y = YAML.safe_load(File.read(ARGV[0])); s = y["jobs"]["ci"]["steps"]
  s.insert(s.index { |x| x["run"] == "npm run build" }, s.pop); File.write(ARGV[1], YAML.dump(y))' "$wf" "$work/early.yml"
expect_fail "mutation:E2E 之前就留下紀錄" check "$work/early.yml"
# 完整驗證的項目不能少、不能改條件
mutate "拿掉單元測試" '/run: npm test$/d'
mutate "單元測試吞掉失敗" 's/run: npm test$/run: npm test || true/'
mutate "E2E 少跑一種瀏覽器" 's/ --project=mobile-safari//'
mutate "拿掉 HIG" 's/playwright test -c playwright.hig.config.js --project=chromium/--version/'
mutate "草稿也跑 E2E" "s/ && steps.scope.outputs.scope != 'fast'//"
mutate "PR 不跑完整驗證" "s/scope != 'fast'/scope == 'x'/"
mutate "驗證前多一個步驟" 's/^      - name: Unit tests/      - run: echo "PATH=." >> "$GITHUB_ENV"\
&/'
mutate "workflow 層指定 shell" 's/^jobs:/defaults: { run: { shell: "sh {0} || true" } }\
&/'
mutate "job 層指定 shell" 's/^    runs-on: ubuntu-latest/&\
    defaults: { run: { shell: "sh {0} || true" } }/'
mutate "步驟換目錄執行" 's/^      - name: Unit tests/&\
        working-directory: docs/'
mutate "步驟帶環境變數" 's/^      - name: Unit tests/&\
        env: { NODE_OPTIONS: "--version" }/'
mutate "放寬 bundle 上限" 's/THRESHOLD_KB: 300/THRESHOLD_KB: 9999/'
mutate "workflow 層環境變數" 's/^jobs:/env: { NODE_OPTIONS: "--version" }\
&/'
mutate "job 層環境變數" 's/^    runs-on: ubuntu-latest/&\
    env: { NODE_OPTIONS: "--version" }/'
mutate "job 換 container" 's/^    runs-on: ubuntu-latest/&\
    container: alpine/'
mutate "步驟容錯" 's/^      - name: Unit tests/&\
        continue-on-error: true/'
mutate "job 加條件" 's/^    runs-on: ubuntu-latest/&\
    if: github.event_name != '"'push'"'/'
# API 契約提醒:要在、要有時限、不掩蓋腳本本身的錯誤
mutate "拿掉 API 契約提醒" '/^      - name: API contract (compare/,/^$/d'
mutate "API 契約提醒沒有時限" '/timeout-minutes: 1$/d'
mutate "API 契約提醒放寬時限" 's/timeout-minutes: 1$/timeout-minutes: 30/'
mutate "API 契約提醒吞掉腳本錯誤" 's/check-api-contract.sh openapi contracts\/openapi.json$/& || true/'
mutate "API 契約提醒換掉副本" 's/openapi contracts\/openapi.json$/openapi \/tmp\/openapi.json/'
mutate "其他步驟加時限" 's/^      - name: Unit tests/&\
        timeout-minutes: 1/'
# 範圍判斷
mutate "範圍寫死" 's/scope="$(scripts\/ci-scope.sh)"/scope=reuse/'
mutate "草稿狀態寫死" 's/\${{ github.event.pull_request.draft }}/true/'
mutate "checkout 別的 commit" 's/uses: actions\/checkout.*/&\
        with:\
          ref: master/'
# 觸發與 runner 數量
mutate "主分支的執行互相擠掉" 's/ && github.ref || github.run_id/ \&\& github.ref || github.ref/'
mutate "主分支的執行會被取消" "s/cancel-in-progress: .*/cancel-in-progress: true/"
mutate "草稿轉為可審查時不重跑" 's/, ready_for_review\]/]/'
mutate "push 用 paths 略過" 's/^  push:/&\
    paths-ignore: ["docs\/**"]/'
mutate "拿掉 push" '/^  push:/,/branches/d'
mutate "多一個平行 job" '$a\
  extra:\
    runs-on: ubuntu-latest\
    steps: []'
mutate "用 matrix 展開" 's/^    runs-on: ubuntu-latest/&\
    strategy: { matrix: { shard: [1, 2] } }/'
exit "$fail"
