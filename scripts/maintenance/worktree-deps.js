#!/usr/bin/env node
/**
 * 作業ツリーの node_modules を、共有の置き場からの APFS の複製で入れる（容量はほぼ増えない）。
 *
 *   node scripts/maintenance/worktree-deps.js [--ignore-scripts]
 *
 * node_modules が無い作業ツリーでだけ働く（ある物は消さない）。lock・.npmrc・Node の版・入れ方が
 * 同じなら npm ci は共有の置き場で1回だけ。macOS でない・別のボリューム・複製の失敗は普通の npm ci。
 * 依存が無い状態で動くので、import は Node の標準と shared-cache.js だけにする
 */

import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  canClone,
  cloneTree,
  diskIO,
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
      io.run("npm", npmArgs, partial);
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
    io.log(`複製できないので普通の npm ci を行う: ${error.message}`);
    io.run("npm", npmArgs, repo);
    return "npm-ci";
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = path.resolve(path.dirname(process.argv[1]), "../..");
  console.log(
    `worktree-deps: ${installDeps(repo, {
      ignoreScripts: process.argv.includes("--ignore-scripts"),
    })}`,
  );
}
