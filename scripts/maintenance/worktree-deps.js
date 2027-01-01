#!/usr/bin/env node
/**
 * 作業ツリーの node_modules を、共有の置き場からの APFS の複製で入れる（容量はほぼ増えない）。
 *
 *   node scripts/maintenance/worktree-deps.js [--ignore-scripts]
 *
 * node_modules が無い作業ツリーでだけ働く（ある物は消さない）。lock・.npmrc・Node の版・入れ方が
 * 同じなら npm ci は共有の置き場で1回だけ。macOS でない・別のボリューム・置き場に書けない・複製の失敗は
 * 普通の npm ci。置き場の npm ci の失敗と容量不足はエラーで終える。
 * 置き場が壊れたと思ったら、その作業ツリーで普通の npm ci。
 * 依存が無い状態で動くので、import は Node の標準と shared-cache.js だけにする
 */

import { createHash } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  canClone,
  canFallBack,
  cloneTree,
  diskIO,
  mustSucceed,
  pruneVersions,
  publishVersion,
  sharedRoot,
} from "./shared-cache.js";

export const MANIFESTS = ["package.json", "package-lock.json", ".npmrc"];
/** 道具が後から作るキャッシュ（作業ツリーの絶対パスを含みうる）は版に入れない */
const TOOL_CACHES = [".cache", ".vite", ".vite-temp"];
const PARTIAL_MODULES = /^node_modules\.tmp-(\d+)$/;

export function depsKey(repo, ignoreScripts, io) {
  const parts = [
    ...MANIFESTS.slice(1).map((name) => io.read(path.join(repo, name))),
    io.nodeVersion,
    io.platform,
    io.arch,
    ignoreScripts,
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function cloneFromStore(repo, root, key, npmArgs, io) {
  io.makeDir(root);
  if (!canClone(root, repo, io))
    throw new Error("共有の置き場と同じボリュームでない");
  const version = publishVersion(
    root,
    key,
    (partial) => {
      for (const name of MANIFESTS) {
        const from = path.join(repo, name);
        if (io.exists(from)) io.put(from, path.join(partial, name));
      }
      mustSucceed(() => io.run("npm", npmArgs, partial));
      for (const name of TOOL_CACHES)
        io.removeTree(path.join(partial, "node_modules", name));
    },
    io,
  );
  const partial = path.join(repo, `node_modules.tmp-${io.pid}`);
  try {
    cloneTree(path.join(version, "node_modules"), partial, io);
    io.move(partial, path.join(repo, "node_modules"));
  } finally {
    io.removeTree(partial);
  }
  pruneVersions(root, key, io);
}

/** 戻り値は何をしたか: "exists"（何もしない）・"cloned"・"npm-ci" */
export function installDeps(
  repo,
  { ignoreScripts = false, root = sharedRoot("deps"), io = diskIO } = {},
) {
  const target = path.join(repo, "node_modules");
  if (io.exists(target)) {
    io.log(`node_modules があるので何もしない（消さない）: ${target}`);
    return "exists";
  }
  // 中断した前回の書きかけ
  for (const name of io.list(repo)) {
    const pid = PARTIAL_MODULES.exec(name)?.[1];
    if (pid && !io.isAlive(Number(pid))) io.removeTree(path.join(repo, name));
  }
  const npmArgs = ["ci", "--prefer-offline"];
  if (ignoreScripts) npmArgs.push("--ignore-scripts");
  try {
    if (io.platform !== "darwin") throw new Error("macOS でない");
    cloneFromStore(repo, root, depsKey(repo, ignoreScripts, io), npmArgs, io);
    return "cloned";
  } catch (error) {
    if (!canFallBack(error)) throw error;
    // 複製の間に別の実行が置いた node_modules を、npm ci（先に消す）で壊さない
    if (io.exists(target)) {
      io.log(`node_modules が置かれたので何もしない: ${error.message}`);
      return "exists";
    }
    io.log(`複製できないので普通の npm ci を行う: ${error.message}`);
    io.run("npm", npmArgs, repo);
    return "npm-ci";
  }
}

/** symlink を通ったパスで呼ばれても同じファイルと分かるように、実体のパスで比べる */
export const invokedDirectly = (argv1, self, realpath) =>
  argv1 !== undefined && realpath(argv1) === self;

const self = fileURLToPath(import.meta.url);
const realpathIfAny = (file) =>
  existsSync(file) ? realpathSync(file) : path.resolve(file);

if (invokedDirectly(process.argv[1], self, realpathIfAny)) {
  const repo = path.resolve(path.dirname(self), "../..");
  console.log(
    `worktree-deps: ${installDeps(repo, {
      ignoreScripts: process.argv.includes("--ignore-scripts"),
    })}`,
  );
}
