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
expect_ok "目前的 stage workflow 通過" check "$wf"

mutate() { name="$1"; script="$2"; sed "$script" "$wf" > "$work/m.yml"; if [ ! -s "$work/m.yml" ] || cmp -s "$wf" "$work/m.yml"; then bad "mutation 沒有改到任何東西:$name"; fi; expect_fail "mutation:$name" check "$work/m.yml"; }

# 觸發
mutate "改成不在 master 觸發" 's/branches: \[master\]/branches: [develop]/'
mutate "加手動觸發" 's/^on:/on:\
  workflow_dispatch:/'
mutate "加 schedule 觸發" 's/^on:/on:\
  schedule:\
    - cron: "0 0 * * *"/'
mutate "加 paths 篩選" 's/^    paths-ignore:/    paths:\
      - "src\/**"\
    paths-ignore:/'
mutate "忽略清單多一項" "s#      - 'docs/\*\*'#      - 'docs/**'\\
      - 'src/**'#"
mutate "忽略清單少一項" "/      - 'docs\/\*\*'/d"
mutate "忽略清單換掉一項" "s#'\*\*/\*.md'#'*.md'#"
mutate "拿掉忽略清單" '/paths-ignore:/,/docs/d'
# 環境隔離
mutate "stage 部署到 master 分支" 's/--branch=staging/--branch=master/'
mutate "加一個 production 部署" '$a\
          npx wrangler pages deploy dist --branch=master'
mutate "加 GitHub Release" '$a\
          gh release create v1'
mutate "build 改用 production 模式" 's/npm run build:staging/npm run build/'
mutate "掃描改成 production" 's/scan-dist\.sh staging/scan-dist.sh production/'
mutate "拿掉 stage 掃描" '/scan-dist\.sh/d'
mutate "拿掉 environment staging" 's/environment: staging/environment: production/'
mutate "事後檢查不看環境值" 's/= "staging" \]/= "production" ]/'
# 版本號
mutate "拿掉 stage 版本號計算" 's/scripts\/beta-version\.sh HEAD/echo 1.0.0/'
mutate "沒把版本號帶進 build" '/VITE_APP_VERSION:/d'
mutate "checkout 沒取完整歷史" '/fetch-depth: 0/d'
mutate "checkout 沒取 tag" '/fetch-tags: true/d'
# 重試與沿用
mutate "拿掉上傳重試" 's/deploy_with_retry$/npx wrangler pages deploy dist --branch=staging/'
mutate "拿掉部署時取回 dist" 's/actions\/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2/actions\/noop@x/'
mutate "拿掉重跑時沿用先前的 dist" 's/gh run download/gh run noop/'
mutate "沿用 dist 時仍重新 build" "s/steps\.reuse\.outputs\.reused != 'true'/true/"
mutate "不保存 dist" 's/dist-staging-\${{ github.run_id }}/x/'
mutate "不保存 dist(拿掉上傳)" 's/actions\/upload-artifact@[0-9a-f]*/actions\/noop@x/'

# 掃描要在部署之前:刪掉掃描那步,再接到檔尾。
grep -v 'scripts/scan-dist.sh staging dist' "$wf" > "$work/late.yml"
printf '%s\n' '        run: scripts/scan-dist.sh staging dist' >> "$work/late.yml"
expect_fail "mutation:掃描排在部署之後" check "$work/late.yml"

# 共同不變式(scripts/check-deploy-common.sh,結構式解析):部署的就是觸發的 commit、不容錯、機密只在步驟層 env、concurrency 隔離。
common() { sh scripts/check-deploy-common.sh "$1" deploy-staging deploy-production; }
mutate_awk() { name="$1"; prog="$2"; src="${3:-$wf}"; awk "$prog" "$src" > "$work/ma.yml"
  if [ ! -s "$work/ma.yml" ] || cmp -s "$src" "$work/ma.yml"; then bad "mutation 沒有改到任何東西:$name"; fi
  expect_fail "mutation:$name" check "$work/ma.yml"; expect_fail "mutation(共同守門直接檢查):$name" common "$work/ma.yml"; }
append_line() { name="$1"; line="$2"; mutate_awk "$name" "{print} END{print \"$line\"}"; }

# checkout 不得指定 ref(block、flow、帶引號)
mutate "checkout 指定 ref(block)" 's/^          fetch-tags: true/          fetch-tags: true\
          ref: main/'
mutate_awk "checkout 指定 ref(flow:with: { ref: x })" '/actions\/checkout@/ { n = NR } { line[NR] = $0 } END { for (i = 1; i <= NR; i++) { print line[i]; if (i == n) { match(line[i], /^ */); pad = substr(line[i], 1, RLENGTH); sub(/- uses:.*/, "", pad); print pad "  with: { ref: x }" } } }'
mutate_awk "checkout 指定 ref(帶引號的鍵)" '/actions\/checkout@/ { n = NR } { line[NR] = $0 } END { for (i = 1; i <= NR; i++) { print line[i]; if (i == n) print "          with: { \"ref\": x, fetch-depth: 0 }" } }'
append_line "run 內 git checkout" "          git checkout main"
append_line "run 內 git switch" "          git switch main"
append_line "run 內 git reset" "          git reset --hard HEAD~1"
# 容錯:run 內任何 || 都不行(不論後面接什麼)
append_line "|| true" "          false || true"
append_line "|| :" "          false || :"
append_line "|| echo" "          false || echo ignored"
append_line "|| /bin/true" "          false || /bin/true"
append_line "一行兩個 ||" "          false || false || true"
append_line "set +e" "          set +e"
append_line "set +o errexit" "          set +o errexit"
mutate "新增 continue-on-error: true" 's/^    timeout-minutes: 20/    timeout-minutes: 20\
    continue-on-error: true/'
mutate "新增 continue-on-error: false(任何值都不行)" 's/^    timeout-minutes: 20/    timeout-minutes: 20\
    continue-on-error: false/'
mutate "新增 continue-on-error: 運算式" 's/^    timeout-minutes: 20/    timeout-minutes: 20\
    continue-on-error: ${{ github.event_name == '"'"'push'"'"' }}/'
# 機密:只能在步驟層 env 的值裡
mutate "機密放在 job 層" 's/^      CF_PAGES_PROJECT:/      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\
      CF_PAGES_PROJECT:/'
mutate "機密放在 job 層(bracket 寫法)" 's/^      CF_PAGES_PROJECT:/      X_TOKEN: ${{ secrets["CLOUDFLARE_API_TOKEN"] }}\
      CF_PAGES_PROJECT:/'
mutate "機密放在 workflow 層" 's/^permissions:/env:\
  X_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\
permissions:/'
append_line "機密出現在 run 內(bracket)" "          echo \${{ secrets['X'] }}"
mutate_awk "機密放在步驟的 with" '/actions\/checkout@/ && !d { print; print "        with:"; print "          token: ${{ secrets.CLOUDFLARE_API_TOKEN }}"; d = 1; next } { print }'
mutate "部署那步沒有 token" '/^          CLOUDFLARE_API_TOKEN: /d'
JOB_ENV='{ print } !d && /^ *timeout-minutes:/ { match($0, /^ */); i = substr($0, 1, RLENGTH); print i "env:"; print i "  X_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}"; d = 1 }'
mutate_awk "機密放在 job 層(以 timeout-minutes 的縮排為準)" "$JOB_ENV"
# 縮排不是固定數字:整份改成 4 格縮排,共同守門仍要通過;在 4 格縮排的版本上做 job 層機密與 ref 的繞過仍要紅。
sed -E 's/^( +)/\1\1/' "$wf" > "$work/four.yml"
expect_ok "4 格縮排的 workflow 通過共同守門(不靠固定縮排)" common "$work/four.yml"
mutate_awk "4 格縮排版:機密放在 job 層" "$JOB_ENV" "$work/four.yml"
awk '/actions\/checkout@/ { n = NR } { line[NR] = $0 } END { for (i = 1; i <= NR; i++) { print line[i]; if (i == n) print "                with: { ref: x }" } }' "$work/four.yml" > "$work/four-ref.yml"
expect_fail "mutation(共同守門直接檢查):4 格縮排版:checkout 指定 ref" common "$work/four-ref.yml"
sed -E 's/^( +)/\1\1/' "$wf" | awk '{ print } END { print "                    false || echo x" }' > "$work/four-or.yml"
expect_fail "mutation(共同守門直接檢查):4 格縮排版:|| echo" common "$work/four-or.yml"
# concurrency
mutate "concurrency 取消進行中的部署" 's/^  cancel-in-progress: false/  cancel-in-progress: true/'
mutate "拿掉 cancel-in-progress" '/^  cancel-in-progress: false/d'
mutate "concurrency group 與另一支相同" 's/^  group: deploy-staging$/  group: deploy-production/'
mutate_awk "concurrency 改成 flow 寫法且取消進行中" '/^concurrency:/ { print "concurrency: { group: deploy-staging, cancel-in-progress: true }"; skip = 1; next } skip && /^ / { next } { skip = 0; print }'
# 允許清單:整行相符、該行只有一個 ||;沒列入的一律紅
awk '/^ALLOW$/ && !d { print "          false || echo allowed"; d = 1 } { print }' scripts/check-deploy-common.sh > "$work/common-allow.sh"
printf '%s\n' '          false || echo allowed' > "$work/allow-line.txt"
awk -v extra="$(cat "$work/allow-line.txt")" '{ print } END { print extra }' "$wf" > "$work/allow-ok.yml"
expect_ok "允許清單內的整行 || 可放行" sh "$work/common-allow.sh" "$work/allow-ok.yml" deploy-staging deploy-production
expect_fail "沒有允許清單時同一行不放行" common "$work/allow-ok.yml"
awk '{ print } END { print "          false || echo allowed || true" }' "$wf" > "$work/allow-two.yml"
expect_fail "允許清單的行再多一個 || 不放行" sh "$work/common-allow.sh" "$work/allow-two.yml" deploy-staging deploy-production
awk '{ print } END { print "          false || echo other" }' "$wf" > "$work/allow-other.yml"
expect_fail "不在允許清單的 || 不放行" sh "$work/common-allow.sh" "$work/allow-other.yml" deploy-staging deploy-production


# 反向:正式 workflow 不能被 stage 守門誤判通過。
expect_fail "正式 workflow 不是 stage workflow" check .github/workflows/deploy-production.yml
exit "$fail"
