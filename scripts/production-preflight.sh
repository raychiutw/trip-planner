#!/bin/sh
# 正式部署開跑前的檢查:deploy-production.yml 的第一關,本機也能跑(照 purrdr.ios 的 production-preflight.sh)。
#   1. package.json 的 version 是 x.y.z,且比最近的正式版 tag 大
#   2. CHANGELOG.md 有該版本的段落(GitHub Release 的「本版更新」取自它)
#   3. tag v<版本> 與 GitHub Release 都還不存在(已存在表示這個版本發過了,要先遞增版本號)
#   4. 同一份內容已成功部署到 stage(查 deploy-staging.yml 的成功 run)
#      只改文件(**/*.md、docs/**)的 commit 不會部署 stage,所以查的是「往前找到第一個動到非文件檔案的 commit」。
# 用法:
#   scripts/production-preflight.sh [commit]              預設 HEAD(CI 用 GITHUB_SHA)
#   scripts/production-preflight.sh --effective-commit [commit]   只印出「實際會部署 stage 的 commit」
# 環境變數:
#   PREFLIGHT_SKIP_RELEASE_LOOKUP=1  略過 gh 的網路查詢(第 3 點的 Release 與第 4 點;本機沒有 gh 或離線時用)
#   PREFLIGHT_CHANGELOG=<路徑>       指向另一份 CHANGELOG(測試用)
#   PREFLIGHT_ROOT=<路徑>            在別的 repo 上跑(測試用)
#   GH_REPO / GITHUB_REPOSITORY      gh 查詢的 repo
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
cd "${PREFLIGHT_ROOT:-$here/..}"

# 與 deploy-staging.yml 的 paths-ignore 同一份清單(check-staging-workflow.sh 守住兩邊一致)。
effective_commit() { # commit
  c="$1"
  while :; do
    parent="$(git rev-parse --verify --quiet "$c^1" || true)"
    [ -n "$parent" ] || { echo "$c 往前找不到動到非文件檔案的 commit" >&2; return 1; }
    # --no-renames:把「程式檔改名成文件」明確算成刪除加新增,不依賴 git 的改名偵測(實測帶 pathspec 時偵測本來就不會合併,這是明示的防線;行為由 preflight-test 守)。
    # -z:路徑以 NUL 分隔,檔名有空白或特殊字元也不會被切壞;這裡只問「有沒有任何非文件路徑」。
    if git diff --no-renames --name-only -z "$parent" "$c" -- ':(exclude,glob)**/*.md' ':(exclude)docs' | grep -qz .; then
      printf '%s\n' "$c"; return 0
    fi
    c="$parent"
  done
}

mode=check
if [ "${1:-}" = "--effective-commit" ]; then mode=effective; shift; fi
sha="$(git rev-parse --verify "${1:-${GITHUB_SHA:-HEAD}}^{commit}")"

if [ "$mode" = effective ]; then effective_commit "$sha"; exit $?; fi

version="$(git show "$sha:package.json" | sed -n 's/^  "version": *"\([^"]*\)".*/\1/p')"
printf '%s\n' "$version" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "package.json 的 version 不是 x.y.z:$version" >&2; exit 1; }

sh "$here/changelog-section.sh" "$version" "${PREFLIGHT_CHANGELOG:-CHANGELOG.md}" >/dev/null

tag="$(git tag --merged "$sha" -l 'v[0-9]*.[0-9]*.[0-9]*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -t. -k1.2,1n -k2,2n -k3,3n | tail -1 || true)"
[ -n "$tag" ] || { echo "$sha 之前沒有正式版 tag(v<x.y.z>);checkout 要 fetch-depth: 0 並取回 tag" >&2; exit 1; }
sh "$here/beta-version.sh" greater "$version" "${tag#v}" || { echo "版本 $version 必須比最近的正式版 tag $tag 大" >&2; exit 1; }

if [ -n "$(git tag -l "v$version")" ]; then
  echo "tag v$version 已存在,這個版本發過了;先遞增版本號" >&2
  exit 1
fi

if [ "${PREFLIGHT_SKIP_RELEASE_LOOKUP:-}" != "1" ]; then
  repo="${GH_REPO:-${GITHUB_REPOSITORY:-}}"
  if gh release view "v$version" ${repo:+-R "$repo"} >/dev/null 2>&1; then
    echo "GitHub Release v$version 已存在,這個版本發過了;先遞增版本號" >&2
    exit 1
  fi
  deployed="$(effective_commit "$sha")"
  runs="$(gh api "repos/${repo:?缺少 GITHUB_REPOSITORY}/actions/workflows/deploy-staging.yml/runs?head_sha=$deployed&event=push&status=success" --jq '.total_count')"
  if [ "$runs" -lt 1 ]; then
    echo "commit ${deployed} 還沒有成功的 stage 部署(deploy-staging.yml);等 stage 部署完成並驗證後再發正式版" >&2
    exit 1
  fi
fi
echo "OK:正式版 $version 可以開跑"
