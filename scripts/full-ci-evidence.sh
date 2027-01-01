#!/bin/sh
# 這個 commit 的內容(tree)是否已經完整驗證過。ci.yml(合併後要不要重跑)與 deploy-production.yml(能不能部署)共用。
# 用法:scripts/full-ci-evidence.sh <commit>,stdout 印出一個字:
#   tested    有一次完整 CI 在「完全相同的 tree」上成功
#   pending   沒有上面的紀錄,但 PR 或主分支的 CI 還在跑
#   untested  其他:查不到、API 失敗、不確定都算這個
# 依據是 ci.yml 跑完整驗證、全部成功後才上傳的 artifact「full-ci-<tree>」;草稿 PR 的快速檢查與略過的執行也會顯示成功,但不會留下它。
# 只認同一個 repo 的 ci.yml、整次執行成功,而且是這個 merge commit 的 PR head,或主分支這個 commit 自己。
set -u
sha="${1:?用法:scripts/full-ci-evidence.sh <commit>}"
repo="${GITHUB_REPOSITORY:?缺少 GITHUB_REPOSITORY}"
untested() { echo "$1" >&2; echo untested; exit 0; }
is_sha() { printf '%s' "$1" | grep -qxE '[0-9a-f]{40}'; }

info="$(gh api "repos/$repo/commits/$sha" --jq '.commit.tree.sha + " " + (.parents[1].sha // "none")')" || untested "查不到 commit $sha"
tree="${info%% *}"; head="${info#* }"
is_sha "$tree" || untested "commit $sha 的 tree 不明:$info"

ids="$(gh api "repos/$repo/actions/artifacts?name=full-ci-$tree&per_page=100" \
  --jq ".artifacts[] | select(.name == \"full-ci-$tree\") | select(.expired == false) | .workflow_run.id")" || untested "查不到完整驗證的紀錄(tree $tree)"
for id in $ids; do
  ok="$(gh api "repos/$repo/actions/runs/$id" --jq "
    .path == \".github/workflows/ci.yml\" and .status == \"completed\" and .conclusion == \"success\"
    and .head_repository.id == .repository.id
    and ((.event == \"pull_request\" and .head_sha == \"$head\")
      or (.event == \"push\" and .head_branch == \"master\" and .head_sha == \"$sha\"))")" || continue
  if [ "$ok" = true ]; then
    echo "tree $tree 已由 CI run $id 完整驗證" >&2
    echo tested
    exit 0
  fi
done

for query in "head_sha=$head&event=pull_request" "head_sha=$sha&event=push"; do
  running="$(gh api "repos/$repo/actions/workflows/ci.yml/runs?$query" --jq '[.workflow_runs[] | select(.status != "completed")] | length')" || continue
  if [ "$running" -gt 0 ]; then
    echo "CI 還在跑($query)" >&2
    echo pending
    exit 0
  fi
done
untested "tree $tree 沒有完整驗證的紀錄"
