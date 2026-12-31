#!/usr/bin/env bash
# 手元（ローカルMac）で重い処理（playwright test・vite build）を同時に走らせる本数を
# 制限するラッパー（BOA-769、2026-10-13）。
#
# 背景: 複数のworktree・セッション（Claude・Codex）が同じMacで並行稼働し、手元で
# npm run test:e2e・npm run build を同時に何本も実行した結果、load averageが
# 15分平均44（8コア）に達した（chrome-headless-shellのプロセスが12〜14本）。
#
# 動作: 「枠」を最大 RYUJIN_HEAVY_MAX_SLOTS 本（既定2）用意し、空き枠が無い間は
# 「順番待ち（n番目）: 何を待っているか」を1行出しながら待つ。順番は着いた時刻の先着で、先頭の人だけが枠を取る。
# 空き枠を確保したらラップしたコマンドを実行し、終了時（成功・失敗問わず）に枠を解放する。待つのは枠だけで、負荷・スワップは表示のみ。
#
# ロックはworktreeをまたいで効く場所（$HOME/.cache/ryujin-local-heavy/、
# worktreeごとの作業ディレクトリの外）に置く。枠にはpidを記録し、そのプロセスが
# 既に無い（kill -9等で死んだ）場合は次に通った別プロセスが枠を回収する（合図を送る権限が無いだけの持ち主は生きている扱い）。
#
# 古い版のこのスクリプト（他の worktree）と同じ置き場を使う。札は waiting/<番号>/pid のまま（since は足しただけ）。
#
# GitHub Actions（CI）では効かない（$CI が true/1 のときは素通しでそのまま実行する。
# CIのジョブは別々のマシン・コンテナで動くため、このマシンローカルの資源競合とは
# 無関係で、ここで待たせる意味が無い）。
#
# 使い方:
#   bash scripts/maintenance/run-heavy.sh <コマンド> [引数...]
#   例: bash scripts/maintenance/run-heavy.sh playwright test --workers=1
#
# 環境変数（テスト用途、通常は既定値のままでよい）:
#   RYUJIN_HEAVY_LOCK_DIR      ロックを置くディレクトリ（既定 $HOME/.cache/ryujin-local-heavy）
#   RYUJIN_HEAVY_MAX_SLOTS     同時に走らせる本数（既定 2）
#   RYUJIN_HEAVY_POLL_INTERVAL 順番待ち中の再試行間隔・秒（既定 2）
#
# 検証: scripts/maintenance/verify-run-heavy-lock.js（実プロセスを3本同時に起動し、
#   同時に走るのが2本までになることを確認する。実タイマー依存のためCIでは走らせない）・
#   verify-run-heavy-queue.sh（順番・札の置き直し・片付け。CI で回す）

set -uo pipefail

if [ $# -eq 0 ]; then
  echo "使い方: run-heavy.sh <コマンド> [引数...]" >&2
  exit 2
fi

# 先頭のコマンドが PATH に無く、このリポジトリの node_modules/.bin にあれば、そちらを使う。
# npm run の外で `run-heavy.sh playwright test …`（AGENTS.md の表の形）と打つと、node_modules/.bin が PATH に無いため
# command not found で落ちていた（2026-11-25 に2回）。npx と同じ解き方をここで1回だけ行う
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if ! command -v "$1" >/dev/null 2>&1 && [ -x "$REPO_ROOT/node_modules/.bin/$1" ]; then
  first="$REPO_ROOT/node_modules/.bin/$1"
  shift
  set -- "$first" "$@"
fi

# CIでは素通し（別マシンで動くためローカルの資源競合が無い）。ここで素通しする
# コマンドそのものには手を入れない（--workers等はpackage.json側では固定せず、
# 下のplaywright検出でローカル実行時にだけ付与する。CI専用ワークフロー
# （e2e-live.yml等）がnpm run test:e2e経由でも既定の並列度を保てるようにするため）
if [ "${CI:-}" = "true" ] || [ "${CI:-}" = "1" ]; then
  "$@"
  exit $?
fi

LOCK_DIR="${RYUJIN_HEAVY_LOCK_DIR:-$HOME/.cache/ryujin-local-heavy}"
MAX_SLOTS="${RYUJIN_HEAVY_MAX_SLOTS:-2}"
POLL_INTERVAL="${RYUJIN_HEAVY_POLL_INTERVAL:-2}"
SLOTS_DIR="$LOCK_DIR/slots"
WAIT_DIR="$LOCK_DIR/waiting"
# mkdir -p が失敗すると（権限・ディスクフル等）、下のチケット取得ループが
# sleep無しで無限に回り続けCPUを専有する。ここで失敗を検知して止める
if ! mkdir -p "$SLOTS_DIR" "$WAIT_DIR"; then
  echo "::error::$LOCK_DIR を作成できません（権限・ディスク容量を確認してください）" >&2
  exit 1
fi

# ラップ対象がplaywrightの場合、ローカル実行時だけ --workers=1 を付ける
# （枠は既定2本。各枠が内部でさらに複数workerを使うと実質の並列数が
# 枠数×workers倍になり、制限の意味が薄れるため）。既に--workersが
# 指定されている場合は上書きしない
cmd_args=("$@")
if [ "$(basename "${cmd_args[0]:-}")" = "playwright" ] || [ "${cmd_args[0]:-}" = "npx" ]; then
  has_workers=0
  for a in "${cmd_args[@]}"; do
    case "$a" in
      --workers*) has_workers=1 ;;
    esac
  done
  if [ "$has_workers" -eq 0 ]; then
    cmd_args+=("--workers=1")
  fi
fi
set -- "${cmd_args[@]}"

# 枠を持つ run-heavy の中から呼ばれた run-heavy は、そのまま実行する（2本目の枠を待つと、先着順では自分の外側を待って詰まる）
if [ -n "${RYUJIN_HEAVY_HOLDER:-}" ] && grep -qsx "$RYUJIN_HEAVY_HOLDER" "$SLOTS_DIR"/*/pid; then
  "$@"
  exit $?
fi

mtime() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null || echo 0; }
owner_of() { cat "$1/pid" 2>/dev/null || true; }

# 持ち主が死んでいると言えるのは「そのプロセスが無い」時だけ。合図を送る権限が無い（sandbox・別の利用者）は生きている
is_dead() {
  local err
  err="$(kill -0 "$1" 2>&1)" && return 1
  case "$err" in *"No such process"*) return 0 ;; esac
  return 1
}

# 順番待ちの札を取る。番号は今ある最大+1（空いた小さい番号を使い回すと、後から来た人が前に入る）
since="$(date +%s)"
ticket=""
take_ticket() {
  local f n max tries=0
  while [ "$tries" -lt 100 ]; do
    max=0
    for f in "$WAIT_DIR"/*; do
      n="${f##*/}"
      case "$n" in '' | *[!0-9]*) continue ;; esac
      [ "$n" -gt "$max" ] && max="$n"
    done
    n=$((max + 1))
    if mkdir "$WAIT_DIR/$n" 2>/dev/null; then
      echo "$since" > "$WAIT_DIR/$n/since"
      echo $$ > "$WAIT_DIR/$n/pid"
      ticket="$n"
      return 0
    fi
    tries=$((tries + 1))
  done
  echo "::error::$WAIT_DIR に順番待ちの札を作れません" >&2
  exit 1
}

acquired_slot=""
# 自分の pid が書いてある物だけを消す（消された後に同じ名を取った他人の札・枠を消さない）
cleanup() {
  if [ -n "$acquired_slot" ] && [ "$(owner_of "$SLOTS_DIR/$acquired_slot")" = "$$" ]; then
    rm -rf "$SLOTS_DIR/$acquired_slot" 2>/dev/null || true
  fi
  drop_ticket
}
drop_ticket() {
  if [ -n "$ticket" ] && [ "$(owner_of "$WAIT_DIR/$ticket")" = "$$" ]; then
    rm -rf "$WAIT_DIR/$ticket" 2>/dev/null || true
  fi
}
trap cleanup EXIT

# 死んだプロセスが残した枠・順番待ちチケットを回収する。回収は1人ずつ
# （2人が同じ死んだ枠を見ると、後の人が、先の回収の後に取り直された生きた枠を消す）
reap_dead() {
  local dir f pid lock="$LOCK_DIR/reap.lock" at
  if ! mkdir "$lock" 2>/dev/null; then
    at="$(mtime "$lock")"
    if [ "$at" -gt 0 ] && [ $(($(date +%s) - at)) -gt 60 ]; then rmdir "$lock" 2>/dev/null || true; fi
    return 0
  fi
  for dir in "$SLOTS_DIR" "$WAIT_DIR"; do
    for f in "$dir"/*; do
      pid="$(owner_of "$f")"
      if [ -n "$pid" ] && is_dead "$pid"; then
        rm -rf "$f" 2>/dev/null || true
      fi
    done
  done
  rmdir "$lock" 2>/dev/null || true
}

try_acquire() {
  local i d
  for i in $(seq 0 $((MAX_SLOTS - 1))); do
    d="$SLOTS_DIR/$i"
    if mkdir "$d" 2>/dev/null; then
      echo $$ > "$d/pid"
      acquired_slot="$i"
      return 0
    fi
  done
  return 1
}

# 自分より先に着いた人の数（着いた時刻、同じ秒なら番号）。古い版の札は since が無いので pid の書かれた時刻。
# pid が別の用途に使い回された札は数えない（数えると列が止まる。消しはしない）
ahead_of_me() {
  local count=0 f other pid at cmd
  for f in "$WAIT_DIR"/*; do
    other="${f##*/}"
    pid="$(owner_of "$f")"
    [ -n "$pid" ] && [ "$pid" != "$$" ] || continue
    cmd="$(ps -o command= -p "$pid" 2>/dev/null || true)"
    case "$cmd" in '' | *run-heavy*) ;; *) continue ;; esac
    at="$(cat "$f/since" 2>/dev/null || mtime "$f/pid")"
    if [ "$at" -lt "$since" ] || { [ "$at" -eq "$since" ] && [ "$other" -lt "$ticket" ]; }; then
      count=$((count + 1))
    fi
  done
  echo "$count"
}

# 何を待っているかの1行
wait_line() {
  local ahead="$1" used=0 holders="" d pid load swap why
  for d in "$SLOTS_DIR"/*; do
    pid="$(owner_of "$d")"
    [ -n "$pid" ] || continue
    used=$((used + 1))
    holders="$holders pid $pid 開始から$(ps -o etime= -p "$pid" 2>/dev/null | tr -d ' ')"
  done
  load="$(uptime | sed 's/.*load average[s]*: *//' | tr ',' ' ' | awk '{print $1}')"
  swap="$(sysctl -n vm.swapusage 2>/dev/null | awk '{print $6}')"
  why="枠の空き待ち"
  [ "$used" -lt "$MAX_SLOTS" ] && why="先に着いた人の順番待ち"
  echo "順番待ち（$((ahead + 1))番目）: ${why}・枠 $used/$MAX_SLOTS 使用中［${holders# }］・負荷 ${load:-不明}・スワップ ${swap:-不明}（負荷とスワップでは待たない）"
}

take_ticket
while true; do
  reap_dead
  # 札が消されていたら、着いた時刻を保ったまま置き直す
  [ "$(owner_of "$WAIT_DIR/$ticket")" = "$$" ] || take_ticket
  ahead="$(ahead_of_me)"
  if [ "$ahead" -eq 0 ] && try_acquire; then
    drop_ticket
    break
  fi
  wait_line "$ahead"
  sleep "$POLL_INTERVAL"
done

export RYUJIN_HEAVY_HOLDER=$$
"$@"
exit $?
