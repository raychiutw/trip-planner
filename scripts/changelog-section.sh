#!/bin/sh
# 印出 CHANGELOG.md 裡某個版本那一段(不含標題行)。
# 標題接受 `## X.Y.Z`、`## [X.Y.Z]`,後面可再接 ` - 日期`;取到下一個 `## ` 為止。
# `## [Unreleased]` 不是版本,不會被當成任何版本的段落。
# 找不到該版本,或那一段是空的就以 1 結束,什麼都不印。
# 用法:scripts/changelog-section.sh <版本號> [CHANGELOG 路徑]
# GitHub Release 的「本版更新」與 production preflight 都從這裡取。
set -eu

version="${1:?用法:scripts/changelog-section.sh <版本號> [CHANGELOG 路徑]}"
file="${2:-CHANGELOG.md}"

printf '%s\n' "$version" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "不是 x.y.z 版本號:$version" >&2; exit 1; }

section="$(awk -v want="$version" '
  /^## / {
    if (found) exit
    h = $0
    sub(/^## \[?/, "", h)
    sub(/\]?( .*)?$/, "", h)
    if (h == want) { found = 1; next }
  }
  found' "$file" | sed '/./,$!d')"

if [ -z "$section" ]; then
  echo "$file 沒有 \"## $version\" 的版本說明" >&2
  exit 1
fi
printf '%s\n' "$section"
