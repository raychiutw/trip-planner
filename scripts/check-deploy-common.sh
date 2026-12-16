#!/bin/sh
# stage 與 production 部署 workflow 共同的不變式(#1825);由 check-staging-workflow.sh、check-production-workflow.sh 呼叫。
# 用法:scripts/check-deploy-common.sh <workflow 路徑> <自己的 concurrency group> <另一支的 group>
#
# 結構式解析(追蹤 YAML 的縮排層級),不靠固定縮排數字,也不是黑名單 pattern:
#   1. 部署的永遠是觸發的那個 commit:checkout 那一步(block 或 flow 寫法的 with)不得有 ref;run 內不得 git checkout／switch／reset
#   2. 關鍵步驟不得容錯:run 內任何 `||` 一律禁止(只有下面的允許清單逐條放行:整行相符、該行只有一個 `||`);
#      `set +e`、`set +o errexit`、`continue-on-error`(任何值)一律禁止
#   3. 機密只放在步驟層 env 的值裡:`secrets` 出現在 workflow 層、job 層、with、run 任何地方都不行
#   4. concurrency:各自的 group、不取消進行中的部署,兩支 group 不同
# 允許清單(目前沒有任何一條:輪詢等容錯都改用 if 判斷,不吞錯誤)。要加就一行一條,寫理由:
allowed_or_lines() {
  cat <<'ALLOW'
ALLOW
}
set -eu
file="${1:?用法:$0 <workflow 路徑> <自己的 group> <另一支的 group>}"
own="${2:?}"; other="${3:?}"
allow_file="$(mktemp)"; trap 'rm -f "$allow_file"' EXIT
allowed_or_lines > "$allow_file"

out="$(awk -v allowf="$allow_file" '
function indent(s) { match(s, /^ */); return RLENGTH }
function trim(s) { sub(/^ +/, "", s); sub(/ +$/, "", s); return s }
function viol(msg) { print "V:" NR ": " msg ":" raw }
function flush_step() {
  if (step_text ~ /actions\/checkout@/ && step_text ~ ("(^|[^A-Za-z0-9_.-])[\"" q "]?ref[\"" q "]? *:")) {
    print "V:" step_start ": checkout 那一步指定 ref(部署的必須是觸發的 commit)"
  }
  step_text = ""
}
function check_shell(t,   n, tmp) {
  tmp = t; n = gsub(/\|\|/, "", tmp)
  if (n > 0 && !((t in allowed) && n == 1)) viol("run 內的 ||(吞掉失敗;要容錯就用 if 判斷,或加進允許清單)")
  if (t ~ /(^|[^A-Za-z0-9_])set +\+e/ || t ~ /set +\+o +errexit/) viol("run 內關掉 errexit")
  if (t ~ /(^|[^A-Za-z0-9_-])git +(checkout|switch|reset)([^A-Za-z0-9_-]|$)/) viol("run 內切換或重設 commit")
}
BEGIN { q = sprintf("%c", 39); while ((getline a < allowf) > 0) { a = trim(a); if (a != "") allowed[a] = 1 } }
{
  raw = $0
  if (raw ~ /^ *$/ || raw ~ /^ *#/) next
  ind = indent(raw); t = trim(raw)
  dash = (t ~ /^- /) ? 2 : 0
  body = dash ? trim(substr(t, 3)) : t

  if (in_run && ind <= run_ind) in_run = 0
  if (in_env && ind <= env_ind) in_env = 0
  if (in_conc && ind <= conc_ind) in_conc = 0
  if (in_steps && (ind < steps_ind || (ind == steps_ind && t !~ /^- /))) { flush_step(); in_steps = 0 }

  if (in_steps && t ~ /^- / && (step_dash < 0 || ind == step_dash)) {
    if (step_dash < 0) step_dash = ind
    flush_step(); step_start = NR
  }
  if (in_steps) step_text = step_text "\n" raw

  if (t ~ /continue-on-error/) viol("continue-on-error(任何值都不行)")

  if (t ~ /secrets *[.\[:]/) {
    if (!(in_steps && !in_run && (in_env || body ~ /(^|[ {,])env *:/))) viol("secrets 只能放在步驟層 env 的值裡")
  }

  if (in_run) { check_shell(t); next }
  if (body ~ /^run: *[|>]/) { in_run = 1; run_ind = ind + dash; next }
  if (body ~ /^run:/) { check_shell(trim(substr(body, 5))) }

  if (body ~ /^env: *$/) { in_env = 1; env_ind = ind + dash }
  if (body ~ /^steps: *$/ && !dash) { in_steps = 1; steps_ind = ind; step_dash = -1; step_text = ""; next }

  if (ind == 0 && t ~ /^concurrency:/) {
    in_conc = 1; conc_ind = 0
    if (t ~ /\{/) {
      line = t
      if (match(line, /group *: *[^,}]+/)) { g = substr(line, RSTART, RLENGTH); sub(/^group *: */, "", g); group = trim(g) }
      if (match(line, /cancel-in-progress *: *[^,}]+/)) { c = substr(line, RSTART, RLENGTH); sub(/^cancel-in-progress *: */, "", c); cancel = trim(c) }
    }
    next
  }
  if (in_conc && t ~ /^group *:/) { g = t; sub(/^group *: */, "", g); group = trim(g) }
  if (in_conc && t ~ /^cancel-in-progress *:/) { c = t; sub(/^cancel-in-progress *: */, "", c); cancel = trim(c) }
}
END {
  if (in_steps) flush_step()
  gsub("[\"" q "]", "", group); gsub("[\"" q "]", "", cancel)
  print "GROUP:" group
  print "CANCEL:" cancel
}' "$file")"

fail=0
err() { echo "$file:$*" >&2; fail=1; }
printf '%s\n' "$out" | grep '^V:' | while IFS= read -r v; do echo "$file:${v#V:}" >&2; done
if printf '%s\n' "$out" | grep -q '^V:'; then fail=1; fi

group="$(printf '%s\n' "$out" | sed -n 's/^GROUP://p')"
cancel="$(printf '%s\n' "$out" | sed -n 's/^CANCEL://p')"
[ "$group" = "$own" ] || err "concurrency group 必須是 $own(實際:${group:-沒有})"
[ "$group" != "$other" ] || err "與另一支 workflow 共用 concurrency group($other)"
[ "$cancel" = "false" ] || err "concurrency 必須 cancel-in-progress: false(不取消進行中的部署;實際:${cancel:-沒有})"
grep -qE '^ *CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}' "$file" || err "部署那一步的 env 缺 CLOUDFLARE_API_TOKEN"
exit "$fail"
