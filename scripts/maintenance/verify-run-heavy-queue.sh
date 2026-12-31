#!/usr/bin/env bash
# run-heavy.sh の順番待ちが先着順で、消えた札を置き直し、持ち主が死んだ札・枠だけを片付け、待っている物を1行で出すことを確かめる（2026-12-31、順番札が消えたまま1番目のまま1時間以上待った）。
# 置き場は使い捨ての一時フォルダだけで、本物の列には触れない。
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
pids=""
trap 'kill $pids 2>/dev/null; rm -rf "$tmp"' EXIT
fail=0
ok() { echo "OK $1"; }
ng() { echo "NG $1"; fail=1; }
check() { if eval "$2"; then ok "$1"; else ng "$1"; fi; }

new_lock() { L="$tmp/$1"; mkdir -p "$L/slots" "$L/waiting"; : > "$L.order"; }
# start <名> <枠の数> <間隔> : release.<名> ができるまで走るジョブを列に並べる。$! は JOB に入る
start() {
  env -u CI -u RYUJIN_HEAVY_HOLDER RYUJIN_HEAVY_LOCK_DIR="$L" RYUJIN_HEAVY_MAX_SLOTS="$2" RYUJIN_HEAVY_POLL_INTERVAL="$3" \
    bash "$here/run-heavy.sh" bash -c 'echo "$1" >> "$2.order"; while [ ! -e "$2.release.$1" ]; do sleep 0.2; done' job "$1" "$L" > "$L.$1.log" 2>&1 &
  JOB=$!
  pids="$pids $JOB"
}
until_true() { local i=0; while ! eval "$1"; do i=$((i + 1)); [ "$i" -gt 150 ] && return 1; sleep 0.2; done; }
ticket_of() { grep -lsx "$1" "$L"/waiting/*/pid | head -n 1; }
release() { : > "$L.release.$1"; }
# 名前に run-heavy を持つ生きた持ち主（古い版の順番待ちの代わり）
fake_waiter() { bash -c 'sleep 60; :' fake-run-heavy >/dev/null 2>&1 & FAKE=$!; pids="$pids $FAKE"; }

# 1. 先着順。小さい番号が空いても後の人は前に入れない
new_lock fifo
start H 1 1; until_true 'grep -qx H "$L.order"'
fake_waiter; mkdir "$L/waiting/1"; echo "$FAKE" > "$L/waiting/1/pid"
start A 1 3; a=$JOB; until_true '[ -n "$(ticket_of '"$a"')" ]'
check "古い版の札（since なし）の後ろに並ぶ" 'until_true "grep -q 2番目 \"$L.A.log\""'
check "待っている物（枠・負荷・スワップ）が1行で出る" 'grep -q "2番目.*枠の空き待ち・枠 1/1 使用中.*負荷 .*スワップ " "$L.A.log"'
kill "$FAKE"; wait "$FAKE" 2>/dev/null
until_true '[ ! -d "$L/waiting/1" ]'
sleep 1
start B 1 1; b=$JOB; until_true '[ -n "$(ticket_of '"$b"')" ]'
release H; release A; release B
wait "$a" "$b"
check "先に着いた順に走る（H A B）" '[ "$(tr "\n" " " < "$L.order")" = "H A B " ]'

# 2. 札が消えたら、着いた時刻のまま置き直す
new_lock lost
start H 1 1; until_true 'grep -qx H "$L.order"'
start A 1 2; a=$JOB; until_true '[ -n "$(ticket_of '"$a"')" ]'
sleep 1
start B 1 1; b=$JOB; until_true '[ -n "$(ticket_of '"$b"')" ]'
rm -rf "$(dirname "$(ticket_of "$a")")"
check "消えた札を置き直す" 'until_true "[ -n \"\$(ticket_of $a)\" ]"'
release H; release A; release B
wait "$a" "$b"
check "置き直しても順番は変わらない（H A B）" '[ "$(tr "\n" " " < "$L.order")" = "H A B " ]'

# 3. 片付けるのは持ち主が死んだ物だけ。pid 1 は合図を送る権限が無いが生きている
new_lock reap
sleep 0 & dead=$!; wait "$dead"
mkdir "$L/slots/0" "$L/slots/1" "$L/waiting/1" "$L/waiting/2"
echo "$dead" > "$L/slots/0/pid"; echo 1 > "$L/slots/1/pid"
echo "$dead" > "$L/waiting/1/pid"; echo 1 > "$L/waiting/2/pid"
start A 2 1; a=$JOB; release A
check "死んだ枠を回収して走り、別の用途の pid の札では止まらない" 'until_true "grep -qx A \"$L.order\""'
wait "$a"
check "死んだ持ち主の札は消える" '[ ! -d "$L/waiting/1" ]'
check "合図を送れないだけの持ち主の枠と札は残す" '[ "$(cat "$L/slots/1/pid")" = 1 ] && [ "$(cat "$L/waiting/2/pid")" = 1 ]'

# 4. 終了時に、他人の pid に替わった枠は消さない
new_lock own
start A 1 1; a=$JOB; until_true 'grep -qx A "$L.order"'
echo 1 > "$L/slots/0/pid"; release A; wait "$a"
check "他人の枠は消さない" '[ "$(cat "$L/slots/0/pid" 2>/dev/null)" = 1 ]'

# 5. 枠の中の run-heavy は2本目の枠を待たない
new_lock nest
out="$L.out"
env -u CI -u RYUJIN_HEAVY_HOLDER RYUJIN_HEAVY_LOCK_DIR="$L" RYUJIN_HEAVY_MAX_SLOTS=1 RYUJIN_HEAVY_POLL_INTERVAL=1 \
  bash "$here/run-heavy.sh" bash "$here/run-heavy.sh" echo nested > "$out" 2>&1 &
n=$!; pids="$pids $n"
check "入れ子は詰まらない" 'until_true "grep -qx nested \"$out\""'

# 6. 古い版（他の worktree）が同じ置き場に混じっても壊れない。古い版の動き: 空いた最小の番号を取り、順番を見ずに枠を取り、
#    終了時に自分が使った番号の札を持ち主を見ずに消す（その番号を取り直した人の札が消える）
mkdir -p "$tmp/old"
cat > "$tmp/old/run-heavy.sh" <<'OLD'
L="$RYUJIN_HEAVY_LOCK_DIR"; n=1
until mkdir "$L/waiting/$n" 2>/dev/null; do n=$((n + 1)); done
echo $$ > "$L/waiting/$n/pid"; slot=""
trap 'rm -rf "$L/slots/$slot" "$L/waiting/$n"' EXIT
until mkdir "$L/slots/0" 2>/dev/null; do sleep 0.2; done
slot=0; echo $$ > "$L/slots/0/pid"; rm -rf "$L/waiting/$n"
"$@"
OLD
new_lock mixed
job='echo "$1" >> "$2.order"; while [ ! -e "$2.release.$1" ]; do sleep 0.2; done'
old_start() { RYUJIN_HEAVY_LOCK_DIR="$L" bash "$tmp/old/run-heavy.sh" bash -c "$job" job "$1" "$L" > "$L.$1.log" 2>&1 & JOB=$!; pids="$pids $JOB"; }
old_start O; o=$JOB; until_true 'grep -qx O "$L.order"'
start A 1 1; a=$JOB; until_true '[ -n "$(ticket_of '"$a"')" ]'
check "新しい版は古い版の枠を待つ" '[ "$(tr "\n" " " < "$L.order")" = "O " ]'
release O; wait "$o"
until_true 'grep -qx A "$L.order"'
old_start P; p=$JOB; until_true '[ -n "$(ticket_of '"$p"')" ]'
sleep 1.2  # 古い版の P が B より前の秒に着くように（同じ秒は番号順になる）
start B 1 1; b=$JOB; until_true '[ -n "$(ticket_of '"$b"')" ]'
rm -rf "$(dirname "$(ticket_of "$b")")"  # 古い版の終了時の削除が当たった状態
check "古い版に札を消されても置き直す" 'until_true "[ -n \"\$(ticket_of $b)\" ]"'
check "新しい版は古い版の札と枠を消さない" '[ -n "$(ticket_of '"$p"')" ] && [ "$(cat "$L/slots/0/pid")" = '"$a"' ]'
release A; release P; release B
wait "$a" "$p" "$b"
check "混じっても全部走り切り、枠は1本ずつ（O A P B）" '[ "$(tr "\n" " " < "$L.order")" = "O A P B " ]'

if [ "$fail" -ne 0 ]; then echo "verify-run-heavy-queue: 失敗"; for f in "$tmp"/*.log; do echo "--- $f"; tail -5 "$f"; done; exit 1; fi
echo "verify-run-heavy-queue: すべて通った"
