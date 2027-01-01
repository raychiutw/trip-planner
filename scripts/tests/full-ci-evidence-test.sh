#!/bin/sh
# scripts/full-ci-evidence.sh、ci-scope.sh、daily-needed.sh 的測試:假的 gh 依網址回固定資料。sh scripts/tests/full-ci-evidence-test.sh
# 最後把判斷條件逐條改壞,確認這裡的案例會轉紅(mutation)。
set -u
root="$(cd "$(dirname "$0")/../.." && pwd)"
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
. "$root/scripts/tests/mutation-helper.sh"

TREE=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
OTHER_TREE=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
MERGE=1111111111111111111111111111111111111111
HEAD=2222222222222222222222222222222222222222
BASE=3333333333333333333333333333333333333333
export GITHUB_REPOSITORY=o/r FAKE="$work/api"

# 假 gh:網址的符號換成 _ 當檔名;沒有檔案等於 API 失敗。
mkdir -p "$work/bin"
cat > "$work/bin/gh" <<'SH'
#!/bin/sh
[ "$1" = api ] && [ "$3" = --jq ] || { echo "假 gh 不認得:$*" >&2; exit 2; }
f="$FAKE/$(printf '%s' "$2" | tr -c 'A-Za-z0-9\n' _)"
[ -f "$f" ] || { echo "HTTP 502:$2" >&2; exit 1; }
jq -r "$4" "$f"
SH
chmod +x "$work/bin/gh"; PATH="$work/bin:$PATH"; export PATH

put() { cat > "$FAKE/$(printf 'repos/o/r/%s' "$1" | tr -c 'A-Za-z0-9\n' _)"; }
gone() { rm -f "$FAKE/$(printf 'repos/o/r/%s' "$1" | tr -c 'A-Za-z0-9\n' _)"; }
artifacts="actions/artifacts?name=full-ci-$TREE&per_page=100"
pr_runs="actions/workflows/ci.yml/runs?head_sha=$HEAD&event=pull_request"
push_runs="actions/workflows/ci.yml/runs?head_sha=$MERGE&event=push"
artifact() { printf '{"artifacts":[{"name":"full-ci-%s","expired":%s,"workflow_run":{"id":7}}]}' "$TREE" "${1:-false}" | put "$artifacts"; }
run7() { # 欄位=值…;預設是「PR 的完整 CI 成功」
  path=.github/workflows/ci.yml event=pull_request status=completed conclusion=success head_sha=$HEAD head_branch=feat head_repo=1
  for kv in "$@"; do eval "${kv%%=*}=\${kv#*=}"; done
  printf '{"path":"%s","event":"%s","status":"%s","conclusion":"%s","head_sha":"%s","head_branch":"%s","head_repository":{"id":%s},"repository":{"id":1}}' \
    "$path" "$event" "$status" "$conclusion" "$head_sha" "$head_branch" "$head_repo" | put actions/runs/7
}
commit() { # tree parents-json
  printf '{"commit":{"tree":{"sha":"%s"}},"parents":%s}' "$1" "$2" | put "commits/$MERGE"
}
MERGE_PARENTS="[{\"sha\":\"$BASE\"},{\"sha\":\"$HEAD\"}]"
idle() { printf '{"workflow_runs":[{"status":"completed"}]}' | put "$1"; }
# 案例的結果。跑 mutation 時 WANT 是預期結果檔:第一個不同的案例就夠了,後面不再跑。
result() {
  printf '%s\t%s\n' "$1" "$2"
  if [ -n "${WANT:-}" ] && ! grep -qxF "$(printf '%s\t%s' "$1" "$2")" "$WANT"; then RED=1; fi
}
reset() { [ -z "${RED:-}" ] || return 0; rm -rf "$FAKE"; mkdir -p "$FAKE"; commit "$TREE" "$MERGE_PARENTS"; artifact; run7; idle "$pr_runs"; idle "$push_runs"; }

evidence_cases() { # <腳本>;每行「案例<TAB>結果」
  ev() { [ -n "${RED:-}" ] || result "$1" "$(sh "$script" "$MERGE" 2>/dev/null)"; }
  script="$1"
  reset; ev "同一份 tree、PR 的完整 CI 成功"
  reset; commit "$OTHER_TREE" "$MERGE_PARENTS"; ev "合併後的 tree 和測過的不同"
  reset; printf '{"artifacts":[]}' | put "$artifacts"; ev "只跑過快速檢查(沒有完整驗證的紀錄)"
  reset; artifact true; ev "紀錄已過期"
  reset; printf '{"artifacts":[{"name":"full-ci-%s","expired":false,"workflow_run":{"id":7}}]}' "$OTHER_TREE" | put "$artifacts"; ev "API 回了別份內容的紀錄"
  reset; run7 conclusion=failure; ev "那次 CI 失敗"
  reset; run7 conclusion=cancelled; ev "那次 CI 被取消"
  reset; run7 conclusion=success status=in_progress; ev "那次 CI 重跑中"
  reset; run7 head_sha=$BASE; ev "紀錄來自別的 PR"
  reset; run7 path=.github/workflows/other.yml; ev "紀錄來自別的 workflow"
  reset; run7 head_repo=2; ev "紀錄來自 fork"
  reset; run7 event=workflow_dispatch; ev "紀錄來自別的事件"
  reset; run7 event=push head_sha=$MERGE head_branch=master; ev "主分支這個 commit 自己跑過完整 CI"
  reset; run7 event=push head_sha=$HEAD head_branch=master; ev "push 的紀錄不是這個 commit"
  reset; run7 event=push head_sha=$MERGE head_branch=other; ev "push 的紀錄不在主分支"
  reset; commit "$TREE" "[{\"sha\":\"$BASE\"}]"; ev "直接 push(不是 merge commit)"
  reset; commit "$TREE" "[{\"sha\":\"$HEAD\"},{\"sha\":\"$BASE\"}]"; ev "PR 的 head 不是第二個 parent"
  reset; gone "commits/$MERGE"; ev "查 commit 失敗"
  reset; gone "$artifacts"; ev "查紀錄失敗"
  reset; gone actions/runs/7; ev "查那次 CI 失敗(API)"
  reset; printf '{}' | put "commits/$MERGE"; ev "commit 回應缺欄位"
  reset; run7 conclusion=failure; printf '{"workflow_runs":[{"status":"in_progress"}]}' | put "$pr_runs"; ev "PR 的 CI 還在跑"
  reset; run7 conclusion=failure; printf '{"workflow_runs":[{"status":"queued"}]}' | put "$push_runs"; ev "主分支的 CI 還在跑"
  reset; printf '{"workflow_runs":[{"status":"in_progress"}]}' | put "$push_runs"; ev "已有完整紀錄時不管別的還在跑"
  reset; run7 conclusion=failure; gone "$pr_runs"; gone "$push_runs"; ev "查進行中的 CI 失敗"
}
scope_cases() { # <ci-scope.sh>
  sc() { [ -n "${RED:-}" ] || result "$1" "$(EVENT_NAME="$2" PR_DRAFT="$3" GITHUB_SHA="$MERGE" sh "$scope" 2>/dev/null)"; }
  scope="$1"
  reset; sc "草稿 PR" pull_request true
  reset; sc "可審查的 PR(就算有紀錄也完整跑)" pull_request false
  reset; sc "PR 沒有草稿欄位" pull_request ""
  reset; sc "合併後內容相同" push ""
  reset; commit "$OTHER_TREE" "$MERGE_PARENTS"; sc "合併後內容不同" push ""
  reset; gone "commits/$MERGE"; sc "合併後查不到" push ""
  reset; run7 conclusion=failure; printf '{"workflow_runs":[{"status":"in_progress"}]}' | put "$push_runs"; sc "PR 的 CI 沒過、主分支自己正在跑" push ""
  reset; sc "正式部署呼叫" workflow_dispatch ""
}
DONE="actions/workflows/mobile.yml/runs?branch=master&status=success&per_page=1"
DEPLOYS="actions/workflows/deploy.yml/runs?branch=master&status=success&per_page=1"
last() { printf '{"workflow_runs":[{"head_sha":"%s","created_at":"%s","updated_at":"%s"}]}' "$2" "$3" "$4" | put "$1"; }
daily_cases() { # <daily-needed.sh>
  dn() { n="$1"; shift; [ -n "${RED:-}" ] || result "$n" "$(GITHUB_SHA="$MERGE" sh "$daily" "$@" 2>/dev/null)"; }
  daily="$1"
  reset; last "$DONE" "$MERGE" 2027-01-01T00:00:00Z 2027-01-01T00:10:00Z; dn "同一個 commit 成功過" mobile.yml
  reset; last "$DONE" "$BASE" 2027-01-01T00:00:00Z 2027-01-01T00:10:00Z; dn "有新 commit" mobile.yml
  reset; printf '{"workflow_runs":[]}' | put "$DONE"; dn "從沒成功過" mobile.yml
  reset; dn "查上次失敗" mobile.yml
  reset; last "$DONE" "$BASE" 2027-01-02T00:00:00Z 2027-01-02T00:10:00Z; last "$DEPLOYS" "$BASE" 2027-01-01T00:00:00Z 2027-01-01T00:05:00Z; dn "上次量測後沒有新部署" mobile.yml deploy.yml
  reset; last "$DONE" "$MERGE" 2027-01-02T00:00:00Z 2027-01-02T00:10:00Z; last "$DEPLOYS" "$BASE" 2027-01-01T23:50:00Z 2027-01-02T00:05:00Z; dn "量測期間才部署完" mobile.yml deploy.yml
  reset; last "$DONE" "$MERGE" 2027-01-02T00:00:00Z 2027-01-02T00:10:00Z; dn "查部署失敗" mobile.yml deploy.yml
  reset; last "$DEPLOYS" "$BASE" 2027-01-01T00:00:00Z 2027-01-01T00:05:00Z; printf '{"workflow_runs":[]}' | put "$DONE"; dn "有部署但從沒量過" mobile.yml deploy.yml
}

cat > "$work/evidence.want" <<'T'
同一份 tree、PR 的完整 CI 成功	tested
合併後的 tree 和測過的不同	untested
只跑過快速檢查(沒有完整驗證的紀錄)	untested
紀錄已過期	untested
API 回了別份內容的紀錄	untested
那次 CI 失敗	untested
那次 CI 被取消	untested
那次 CI 重跑中	untested
紀錄來自別的 PR	untested
紀錄來自別的 workflow	untested
紀錄來自 fork	untested
紀錄來自別的事件	untested
主分支這個 commit 自己跑過完整 CI	tested
push 的紀錄不是這個 commit	untested
push 的紀錄不在主分支	untested
直接 push(不是 merge commit)	untested
PR 的 head 不是第二個 parent	untested
查 commit 失敗	untested
查紀錄失敗	untested
查那次 CI 失敗(API)	untested
commit 回應缺欄位	untested
PR 的 CI 還在跑	pending
主分支的 CI 還在跑	pending
已有完整紀錄時不管別的還在跑	tested
查進行中的 CI 失敗	untested
T
cat > "$work/scope.want" <<'T'
草稿 PR	fast
可審查的 PR(就算有紀錄也完整跑)	full
PR 沒有草稿欄位	full
合併後內容相同	reuse
合併後內容不同	full
合併後查不到	full
PR 的 CI 沒過、主分支自己正在跑	full
正式部署呼叫	full
T
cat > "$work/daily.want" <<'T'
同一個 commit 成功過	false
有新 commit	true
從沒成功過	true
查上次失敗	true
上次量測後沒有新部署	false
量測期間才部署完	true
查部署失敗	true
有部署但從沒量過	true
T
compare() { # 名稱 want got
  while IFS="$(printf '\t')" read -r n w; do
    g="$(awk -F '\t' -v n="$n" '$1==n{print $2}' "$3")"
    if [ "$g" = "$w" ]; then pass "$1:$n → $w"; else bad "$1:$n(預期 $w,實得 [$g])"; fi
  done < "$2"
}
evidence_cases "$root/scripts/full-ci-evidence.sh" > "$work/evidence.got"; compare evidence "$work/evidence.want" "$work/evidence.got"
scope_cases "$root/scripts/ci-scope.sh" > "$work/scope.got"; compare scope "$work/scope.want" "$work/scope.got"
daily_cases "$root/scripts/daily-needed.sh" > "$work/daily.got"; compare daily "$work/daily.want" "$work/daily.got"

# mutation:判斷條件改壞後,上面的案例至少要有一個變
mutant() { # 種類 名稱 sed
  case "$1" in evidence) src=full-ci-evidence.sh ;; scope) src=ci-scope.sh ;; daily) src=daily-needed.sh ;; esac
  mkdir -p "$work/mut"; cp "$root/scripts/full-ci-evidence.sh" "$work/mut/"
  sed_mutation "mutation:$2" "$3" "$root/scripts/$src" "$work/mut/$src" || return 0
  WANT="$work/$1.want" RED=""
  "$1_cases" "$work/mut/$src" > "$work/mut.got"
  if [ -n "$RED" ]; then pass "mutation:$2"; else bad "mutation:$2(沒有案例轉紅)"; fi
  WANT="" RED=""
}
mutant evidence "不比對 tree" "s/\.commit\.tree\.sha/\"$TREE\"/"
mutant evidence "取第一個 parent" 's/parents\[1\]/parents[0]/'
mutant evidence "不看是否過期" 's/select(\.expired == false)/select(true)/'
mutant evidence "不核對紀錄名稱" 's/select(\.name == [^)]*) | //'
mutant evidence "不看是哪支 workflow" 's/\.path == \\"[^"]*\\"/true/'
mutant evidence "不看是否跑完" 's/\.status == \\"completed\\" and/true and/'
mutant evidence "不看結論" 's/\.conclusion == \\"success\\"/true/'
mutant evidence "接受 fork" 's/\.head_repository\.id == \.repository\.id/true/'
mutant evidence "不看 PR 的 head" 's/and \.head_sha == \\"\$head\\"//'
mutant evidence "不看事件" 's/\.event == \\"pull_request\\" and/true and/'
mutant evidence "push 不看 commit" 's/and \.head_sha == \\"\$sha\\"//'
mutant evidence "push 不看分支" 's/and \.head_branch == \\"master\\"//'
mutant evidence "查不到 commit 也算測過" 's/untested "查不到 commit.*/{ echo tested; exit 0; }/'
mutant evidence "查不到紀錄也算測過" 's/untested "查不到完整驗證的紀錄.*/{ echo tested; exit 0; }/'
mutant evidence "不分辨還在跑" 's/echo pending/echo untested/'
mutant scope "草稿也完整跑" 's/echo fast/echo full/'
mutant scope "可審查的 PR 也只跑快速檢查" 's/= "true"/!= "x"/'
mutant scope "還在跑就略過" 's/= tested/!= untested/'
mutant scope "內容不同也略過" 's/= tested/!= x/'
mutant daily "不看 commit" 's/"\$last" = "\$GITHUB_SHA"/-n "$last"/'
mutant daily "用部署開始時間" 's/updated_at/created_at/'
mutant daily "查不到就不跑" 's/|| need/|| skip/'
exit "$fail"
