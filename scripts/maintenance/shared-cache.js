/**
 * 作業ツリーで共有する置き場（~/.cache/boatai/<種類>/）の版の出し入れと、APFS の複製。
 *
 * 版の名前は sha256（64桁）。書きかけは <版>.tmp-<pid> に作って rename するので、途中の版は使われない。
 * 版の更新時刻を「最後に使った時刻」にし、今の版でなく UNUSED_DAYS 日使われていない版を消す。
 * 消すのは下の2つの形の名前だけ。作業ツリーへは複製（cp -c）で渡し、symlink・hardlink は使わない
 * （作業ツリーの書き換えが共有の実体に届かないようにする）
 */

import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

/** 目安（根拠なし） */
export const UNUSED_DAYS = 14;
const VERSION_NAME = /^([0-9a-f]{64})(\.zip)?$/;
const PARTIAL_NAME = /^[0-9a-f]{64}(?:\.tmp-(\d+)|\.zip\.(\d+)\.tmp)$/;

export const sharedRoot = (kind, env = process.env, home = os.homedir()) =>
  path.join(env.BOATAI_CACHE_DIR || path.join(home, ".cache", "boatai"), kind);

/** 実際のファイル操作。試験はこの形の偽物を渡す */
export const diskIO = {
  platform: process.platform,
  arch: process.arch,
  nodeVersion: process.version,
  pid: process.pid,
  now: () => Date.now(),
  exists: (file) => existsSync(file),
  read: (file) => (existsSync(file) ? readFileSync(file, "utf8") : ""),
  put: (from, to) => copyFileSync(from, to),
  list: (dir) => readdirSync(dir),
  modifiedAt: (file) => statSync(file).mtimeMs,
  touch: (file) => utimesSync(file, new Date(), new Date()),
  device: (dir) => statSync(dir).dev,
  makeDir: (dir) => mkdirSync(dir, { recursive: true }),
  move: (from, to) => renameSync(from, to),
  removeTree: (target) => rmSync(target, { recursive: true, force: true }),
  // cp の失敗の理由（容量不足か）を読むため、cp の標準エラーだけは受け取る
  run: (command, args, cwd) =>
    execFileSync(command, args, {
      cwd,
      stdio: ["inherit", "inherit", command === "/bin/cp" ? "pipe" : "inherit"],
    }),
  isAlive: (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return error.code !== "ESRCH";
    }
  },
  log: (line) => console.warn(line),
};

/** 版を作る処理。失敗は退避しない（作業ツリーで同じ物を作り直しても直らない） */
export function mustSucceed(work) {
  try {
    work();
  } catch (error) {
    error.noFallback = true;
    throw error;
  }
}

/**
 * 共有を諦めて作業ツリーに直に作ってよい失敗か。容量不足は、直に作ると更に書くので不可。
 * cp の標準エラーが約1MB を超えると ENOBUFS になって理由が読み切れないので、これも不可
 */
export const canFallBack = (error) =>
  !error.noFallback &&
  !["ENOSPC", "ENOBUFS"].includes(error.code) &&
  !/No space left on device/.test(`${error.message}\n${error.stderr ?? ""}`);

/** cp -c は複製できないと黙って通常のコピーになるので、先に macOS と同じボリュームを確かめる */
export const canClone = (from, to, io) =>
  io.platform === "darwin" && io.device(from) === io.device(to);

/** to はまだ無いこと（あると中に入れ子で写る） */
export const cloneTree = (from, to, io) =>
  io.run("/bin/cp", ["-c", "-R", from, to]);

/** root/key を用意して返す。無ければ build(書きかけの場所) で作る。同時に走った時は先に置いた方を使う */
export function publishVersion(root, key, build, io) {
  const dir = path.join(root, key);
  if (!io.exists(dir)) {
    const partial = `${dir}.tmp-${io.pid}`;
    io.removeTree(partial);
    io.makeDir(partial);
    try {
      build(partial);
      io.move(partial, dir);
    } catch (error) {
      if (!io.exists(dir)) throw error;
    } finally {
      io.removeTree(partial);
    }
  }
  io.touch(dir);
  return dir;
}

/** 消してよい名前か（純関数）。書きかけは持ち主が終わった物、版は今の版でなく長く使われていない物 */
export function isStale(name, modifiedAt, { keep, now, isAlive }) {
  const partial = PARTIAL_NAME.exec(name);
  if (partial) return !isAlive(Number(partial[1] ?? partial[2]));
  const version = VERSION_NAME.exec(name);
  return (
    version !== null &&
    version[1] !== keep &&
    now - modifiedAt > UNUSED_DAYS * 24 * 60 * 60 * 1000
  );
}

/** 片付けに失敗しても呼び手は落とさず、理由を1行で出す */
export function pruneVersions(root, keep, io) {
  const report = (target, error) =>
    io.log(`共有の置き場を片付けられない: ${target}: ${error.message}`);
  let names;
  try {
    names = io.list(root);
  } catch (error) {
    report(root, error);
    return;
  }
  const rules = { keep, now: io.now(), isAlive: io.isAlive };
  for (const name of names) {
    const target = path.join(root, name);
    try {
      if (!VERSION_NAME.test(name) && !PARTIAL_NAME.test(name)) continue;
      if (!isStale(name, io.modifiedAt(target), rules)) continue;
      // 消している途中の版を使われないように、先に名前を外す
      const doomed = VERSION_NAME.exec(name)
        ? `${path.join(root, name.slice(0, 64))}.tmp-${io.pid}`
        : target;
      if (doomed !== target) io.move(target, doomed);
      io.removeTree(doomed);
    } catch (error) {
      report(target, error);
    }
  }
}
