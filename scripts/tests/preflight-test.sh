#!/bin/sh
# scripts/production-preflight.sh 的測試:在暫存 repo 造歷史。sh scripts/tests/preflight-test.sh
set -u
script="$(cd "$(dirname "$0")/.." && pwd)/production-preflight.sh"
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
eq() { if [ "$2" = "$3" ]; then pass "$1"; else bad "$1(預期 [$3],實得 [$2])"; fi; }
expect_ok() { name="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$name"; else bad "$name(預期通過卻失敗)"; fi; }
expect_fail() { name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name(預期失敗卻通過)"; else pass "$name"; fi; }

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
cd "$work" && git init -q -b master repo && cd repo
git config user.email t@t; git config user.name t; git config commit.gpgsign false
unset GITHUB_SHA
export PREFLIGHT_ROOT="$work/repo" PREFLIGHT_SKIP_RELEASE_LOOKUP=1
pre() { sh "$script" "$@"; }
setver() { printf '{\n  "name": "tripline",\n  "version": "%s"\n}\n' "$1" > package.json; }
changelog() { printf '# Changelog\n\n## [Unreleased]\n\n## [%s] - 2026-12-16\n\n- 改了東西\n' "$1" > CHANGELOG.md; }
commit() { git add -A; git commit -q --allow-empty -m "$1"; }

setver 2.62.2; changelog 2.62.2; commit base; git tag v2.62.2
setver 2.63.0; changelog 2.63.0; commit "release 2.63.0"
expect_ok "版本遞增、有 CHANGELOG 段落、沒有 tag:通過" pre

# 版本與 CHANGELOG
changelog 2.62.2; commit "changelog 沒更新"
expect_fail "CHANGELOG 沒有這個版本的段落" pre
changelog 2.63.0; commit fix
expect_ok "補上段落後通過" pre

# 版本必須是 x.y.z 且大於最近 tag
setver 2.62.2; changelog 2.62.2; commit "版本沒遞增"
expect_fail "版本沒有比最近 tag 大" pre
setver 2.63; changelog 2.63; commit "壞格式"
expect_fail "版本不是 x.y.z" pre
setver 2.63.0; changelog 2.63.0; commit "回正常"
expect_ok "回到正常" pre

# v<版本> tag 已存在
git tag v2.63.0
expect_fail "v<版本> tag 已存在" pre
git tag -d v2.63.0 >/dev/null
expect_ok "刪掉 tag 後通過" pre

# 沒有任何 tag
git tag -d v2.62.2 >/dev/null
expect_fail "沒有任何正式版 tag" pre
git tag v2.62.2

# 只改文件的 commit 不出 stage 部署:「實際部署的 commit」要往前找到最近一個動到程式的 commit。
code=$(git rev-parse HEAD)
mkdir -p docs src; echo a > docs/a.txt; echo '# x' > README.md; echo '# y' > docs/n.md; commit "只改文件"
echo b >> CHANGELOG.md; commit "只改 md"
eq "只改文件(md 與 docs/**)的 commit 往前找到程式 commit" "$(pre --effective-commit)" "$code"
echo c > src/a.ts; commit "改程式"
eq "有動到 src 的 commit 就是自己" "$(pre --effective-commit)" "$(git rev-parse HEAD)"
echo d > notes.txt; commit "根目錄非 md 檔也算程式"
eq "根目錄 .txt 不屬於忽略清單" "$(pre --effective-commit)" "$(git rev-parse HEAD)"

# 程式檔改名成文件檔:偵測改名時只看到新路徑(在忽略清單內)會漏掉程式變動;--no-renames 會把它算成刪除加新增。
# 檔名帶空白與非 ASCII 也不能被切壞(-z)。
git mv src/a.ts "docs/改名 後.md"; commit "程式檔改名成文件"
eq "程式檔改名成 docs 下的文件仍算動到程式" "$(pre --effective-commit)" "$(git rev-parse HEAD)"
echo e > "src/空白 檔.ts"; git add -A; commit "檔名有空白"
eq "檔名有空白與非 ASCII 的程式檔" "$(pre --effective-commit)" "$(git rev-parse HEAD)"

# mutation:把 preflight 改壞,「原本會擋下」的狀態必須變成放行(證明檢查有效,不是恆真)。
# 變異版放在暫存的 scripts 目錄,連同它用 $0 找到的兄弟腳本。
mkdir -p "$work/scripts"; cp "$(dirname "$script")/changelog-section.sh" "$(dirname "$script")/beta-version.sh" "$work/scripts/"
mutant="$work/scripts/production-preflight.sh"
caught() { # 名稱 sed 腳本:目前的 repo 狀態原版必須失敗、變異版必須通過
  name="$1"
  sed "$2" "$script" > "$mutant"
  if [ ! -s "$mutant" ] || cmp -s "$script" "$mutant"; then bad "mutation 沒有改到任何東西:$name"; return; fi
  expect_fail "mutation 前提:$name(原版擋下)" sh "$script"
  expect_ok "mutation:$name(變異版放行,代表原檢查有效)" sh "$mutant"
}
setver 2.63.0; changelog 2.62.2; commit "m1"
caught "拿掉 CHANGELOG 段落檢查" '/changelog-section\.sh/d'
setver 2.62.1; changelog 2.62.1; commit "m2"
caught "拿掉版本必須大於 tag" '/beta-version\.sh" greater/d'
setver 2.63.0; changelog 2.63.0; commit "m3"
# 同名 tag 在別的分支上(不是祖先):版本比較看不到它,只有「tag 已存在」檢查擋得住
git checkout -q -b side HEAD~1; commit "side"; git tag v2.63.0; git checkout -q master
caught "拿掉 tag 已存在檢查" '/if \[ -n "\$(git tag -l "v\$version")" \]; then/,/^fi$/d'
git tag -d v2.63.0 >/dev/null
exit "$fail"
