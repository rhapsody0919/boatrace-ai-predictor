import { readdirSync, rmSync } from "node:fs";
import path from "node:path";

/**
 * 再生用の HAR のコピー（e2e/fixtures.js の replayHarPath）の後片付け。
 * worker のプロセスごとに十数MB以上のコピーを書くので、消さないと作業ツリーに積み上がる。
 * global-setup と global-teardown の両方から呼び、持ち主のプロセスが終わった物だけを消す
 * （同じ作業ツリーで動いている別の playwright のコピーは残る）
 */

/** replayHarPath が付ける名前。これと形が違うファイル（api.har 等）には触らない */
const COPY_NAME = /^\.replay-api-(\d+)\.har$/;

/** names のうち、持ち主のプロセスが生きていないコピーの名前（純関数） */
export function staleReplayCopies(names, isAlive) {
  return names.filter((name) => {
    const match = COPY_NAME.exec(name);
    return match !== null && !isAlive(Number(match[1]));
  });
}

/**
 * シグナル 0 は何も送らず、存在だけを調べる。「そのプロセスは無い」と言い切れる
 * ESRCH 以外（権限が無い等）は生きている扱いにする。番号が使い回された時も残る側になる
 */
export function isProcessAlive(
  pid,
  kill = (target, signal) => process.kill(target, signal),
) {
  try {
    kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}

/** 消せなくても検査は落とさない（残るのはディスクの無駄だけ）。理由は1行で出す */
export function removeStaleReplayCopies(
  dir,
  {
    list = readdirSync,
    remove = (file) => rmSync(file, { force: true }),
    isAlive = isProcessAlive,
    log = console.warn,
  } = {},
) {
  const report = (target, error) =>
    log(`[e2e] 再生用のコピーを片付けられない: ${target}: ${error.message}`);
  let names;
  try {
    names = list(dir);
  } catch (error) {
    // 録画を一度も取得していない作業ツリーには、置き場ごと無い
    if (error.code !== "ENOENT") report(dir, error);
    return;
  }
  for (const name of staleReplayCopies(names, isAlive)) {
    const file = path.join(dir, name);
    try {
      remove(file);
    } catch (error) {
      report(file, error);
    }
  }
}
