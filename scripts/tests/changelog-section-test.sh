#!/bin/sh
# scripts/changelog-section.sh 的測試:三種標題格式、[Unreleased] 不算版本、缺段落、空段落。
set -u
script="$(cd "$(dirname "$0")/.." && pwd)/changelog-section.sh"
fail=0
pass() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fail=1; }
eq() { if [ "$2" = "$3" ]; then pass "$1"; else bad "$1(預期 [$3],實得 [$2])"; fi; }
expect_fail() { name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name(預期失敗卻通過)"; else pass "$name"; fi; }

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
cat > "$work/c.md" <<'MD'
# Changelog

## [Unreleased]

- 還沒發的

## [2.62.2] - 2026-12-15

### Fixed
- 方括號加日期

## 2.62.1

- 純版本標題

## [2.62.0]

- 只有方括號

## 2.61.9 - 2026-12-01

- 純版本加日期

## 2.61.8

## 2.61.7

- 前一版
MD
sec() { sh "$script" "$1" "$work/c.md"; }

eq "[x.y.z] - 日期" "$(sec 2.62.2)" "### Fixed
- 方括號加日期"
eq "x.y.z" "$(sec 2.62.1)" "- 純版本標題"
eq "[x.y.z]" "$(sec 2.62.0)" "- 只有方括號"
eq "x.y.z - 日期" "$(sec 2.61.9)" "- 純版本加日期"
expect_fail "[Unreleased] 不是版本" sec Unreleased
expect_fail "缺段落" sec 9.9.9
expect_fail "空段落" sec 2.61.8
expect_fail "版本前綴不可誤配(2.62 不等於 2.62.2)" sec 2.62
exit "$fail"
