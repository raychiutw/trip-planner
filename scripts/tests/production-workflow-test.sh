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
expect_ok "目前的 production workflow 通過" check "$wf"

mutate() { name="$1"; script="$2"; sed "$script" "$wf" > "$work/m.yml"; if [ ! -s "$work/m.yml" ] || cmp -s "$wf" "$work/m.yml"; then bad "mutation 沒有改到任何東西:$name"; fi; expect_fail "mutation:$name" check "$work/m.yml"; }

# 觸發:只有手動、只能 master
mutate "拿掉手動觸發" 's/^  workflow_dispatch:/  workflow_call:/'
mutate "加 push 觸發" 's/^  workflow_dispatch:/  push:\
  workflow_dispatch:/'
mutate "加 schedule 觸發" 's/^  workflow_dispatch:/  schedule:\
  workflow_dispatch:/'
mutate "加 workflow_run 觸發" 's/^  workflow_dispatch:/  workflow_run:\
  workflow_dispatch:/'
mutate "拿掉限 master 的條件" "s/github\.ref == 'refs\/heads\/master'/true/g"
awk '/github\.ref == .refs\/heads\/master./ && !done { sub(/github\.ref == .refs\/heads\/master./, "true"); done = 1 } { print }' "$wf" > "$work/pre.yml"
if cmp -s "$wf" "$work/pre.yml"; then bad "mutation 沒有改到任何東西:preflight 沒限 master"; fi
expect_fail "mutation:preflight 沒限 master" check "$work/pre.yml"
# preflight 與掃描
mutate "拿掉 preflight" '/scripts\/production-preflight\.sh/d'
mutate "build 不等 preflight" 's/needs: \[preflight, check, test\]/needs: [check, test]/'
mutate "拿掉 production 掃描" '/scan-dist\.sh production/d'
mutate "掃描改成 staging" 's/scan-dist\.sh production/scan-dist.sh staging/'
grep -v 'scripts/scan-dist.sh production dist' "$wf" > "$work/late.yml"
printf '%s\n' '        run: scripts/scan-dist.sh production dist' >> "$work/late.yml"
expect_fail "mutation:掃描排在部署之後" check "$work/late.yml"
# 環境隔離
mutate "部署到 staging 分支" 's/--branch=master/--branch=staging/'
mutate "拿掉 --branch=master" 's/ --branch=master//'
mutate "build 用 stage 模式" 's/run: npm run build$/run: npm run build:staging/'
mutate "build 帶 --mode staging" 's/run: npm run build$/run: npm run build -- --mode staging/'
mutate "含 stage api 網址" '$a\
          echo https://trip-planner-api.lean-lean.workers.dev'
mutate "含 staging 別名網址" '$a\
          echo https://staging.example.pages.dev'
mutate "拿掉 environment production" 's/environment: production/environment: staging/'
# CI 確認(沿用 purrdr 的 #1177:以 PR head 查)
mutate "CI 查詢改用合併 commit 的 SHA" 's/head_sha=\$head/head_sha=$SHA/g'
mutate "CI 查詢沒限定 pull_request 事件" 's/&event=pull_request//g'
mutate "不取合併 commit 的第二個 parent" 's/parents\[1\]\.sha/parents[0].sha/'
mutate "CI 未通過時不再重跑(拿掉退路)" "s/needs\.check\.outputs\.tested != 'true'/false/"
# 重試與沿用
mutate "拿掉上傳重試" 's/deploy_with_retry$/npx wrangler pages deploy dist --branch=master/'
mutate "拿掉部署時取回 dist" 's/actions\/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2/actions\/noop@x/'
mutate "拿掉重跑時沿用先前的 dist" 's/gh run download/gh run noop/'
mutate "沿用 dist 時仍重新 build" "s/steps\.reuse\.outputs\.reused != 'true'/true/"
mutate "不保存 dist" 's/dist-production-\${{ github.run_id }}/x/'
mutate "不保存 dist(拿掉上傳)" 's/actions\/upload-artifact@[0-9a-f]*/actions\/noop@x/'
# 事後檢查與 Release
mutate "拿掉事後檢查的環境值比對" 's/= "production" \]/= "staging" ]/'
mutate "拿掉 production api 健康檢查" '/\/api\/health/d'
mutate "拿掉建立 Release" 's/gh release create/echo skip/'
mutate "Release 不取自 CHANGELOG" 's/scripts\/changelog-section\.sh/echo/'
mutate "Release 不以部署的 commit 為目標" 's/--target "\$GITHUB_SHA"/--target master/'
mutate "Release 不等事後檢查" 's/needs: \[preflight, verify\]/needs: [preflight]/'
# 共同不變式(scripts/check-deploy-common.sh,結構式解析):部署的就是觸發的 commit、不容錯、機密只在步驟層 env、concurrency 隔離。
common() { sh scripts/check-deploy-common.sh "$1" deploy-production deploy-staging; }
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
mutate "concurrency group 與另一支相同" 's/^  group: deploy-production$/  group: deploy-staging/'
mutate_awk "concurrency 改成 flow 寫法且取消進行中" '/^concurrency:/ { print "concurrency: { group: deploy-production, cancel-in-progress: true }"; skip = 1; next } skip && /^ / { next } { skip = 0; print }'
# 允許清單:整行相符、該行只有一個 ||;沒列入的一律紅
awk '/^ALLOW$/ && !d { print "          false || echo allowed"; d = 1 } { print }' scripts/check-deploy-common.sh > "$work/common-allow.sh"
printf '%s\n' '          false || echo allowed' > "$work/allow-line.txt"
awk -v extra="$(cat "$work/allow-line.txt")" '{ print } END { print extra }' "$wf" > "$work/allow-ok.yml"
expect_ok "允許清單內的整行 || 可放行" sh "$work/common-allow.sh" "$work/allow-ok.yml" deploy-production deploy-staging
expect_fail "沒有允許清單時同一行不放行" common "$work/allow-ok.yml"
awk '{ print } END { print "          false || echo allowed || true" }' "$wf" > "$work/allow-two.yml"
expect_fail "允許清單的行再多一個 || 不放行" sh "$work/common-allow.sh" "$work/allow-two.yml" deploy-production deploy-staging
awk '{ print } END { print "          false || echo other" }' "$wf" > "$work/allow-other.yml"
expect_fail "不在允許清單的 || 不放行" sh "$work/common-allow.sh" "$work/allow-other.yml" deploy-production deploy-staging
mutate "非 master 觸發改成靜默略過(preflight 用 if 限 master)" 's/^    name: 發版前檢查/    name: 發版前檢查\
    if: github.ref == '"'"'refs\/heads\/master'"'"'/'
mutate "拿掉非 master 的明確失敗" '/\[ "\$GITHUB_REF" != "refs\/heads\/master" \]/,/^          fi$/d'

exit "$fail"
