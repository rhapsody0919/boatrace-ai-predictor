#!/usr/bin/env node
/**
 * E2E の再生用 HAR のコピーは、終わったプロセスの分だけを始めと終わりに消す（作業ツリーに積み上げず、動いている実行も壊さない）。
 *
 * ファイルは消さない。一覧・生死・削除を引数で差し替えて、何を消すかだけを確かめる。
 */

import assert from "node:assert/strict";
import path from "node:path";
import {
  isProcessAlive,
  removeStaleReplayCopies,
  staleReplayCopies,
} from "../../e2e/replay-copy-cleanup.js";

const DIR = path.join("work", "e2e", "recordings");
const DEAD = ".replay-api-41001.har";
const LIVE = ".replay-api-41002.har";
const OTHERS = [
  "api.har",
  "meta.json",
  "bodies",
  ".source-sha256",
  ".replay-api-.har",
  ".replay-api-abc.har",
  ".replay-api-41001.har.tmp",
  "x.replay-api-41001.har",
  "replay-api-41001.har",
];

// 消すのは、形が一致し持ち主が終わった物だけ
assert.deepEqual(
  staleReplayCopies([DEAD, LIVE, ...OTHERS], (pid) => pid === 41002),
  [DEAD],
);

// 存在しない（ESRCH）と言い切れる時だけ終わった扱い。調べるだけでシグナルは送らない
const killThrowing = (code) => () => {
  throw Object.assign(new Error(code), { code });
};
const sent = [];
assert.equal(
  isProcessAlive(41001, (pid, signal) => sent.push([pid, signal])),
  true,
);
assert.deepEqual(sent, [[41001, 0]]);
assert.equal(isProcessAlive(41001, killThrowing("ESRCH")), false);
assert.equal(isProcessAlive(41001, killThrowing("EPERM")), true);
assert.equal(isProcessAlive(41001, killThrowing("EINVAL")), true);
assert.equal(isProcessAlive(process.pid), true);

// teardown の時に生きていた worker の分は残り、次の実行の始めで消える
const files = new Set([DEAD, LIVE, ...OTHERS]);
const alive = new Set([41002]);
const logs = [];
const io = {
  list: (dir) => {
    assert.equal(dir, DIR);
    return [...files];
  },
  remove: (file) => {
    assert.equal(path.dirname(file), DIR);
    files.delete(path.basename(file));
  },
  isAlive: (pid) => alive.has(pid),
  log: (line) => logs.push(line),
};
removeStaleReplayCopies(DIR, io);
assert.deepEqual([...files], [LIVE, ...OTHERS]);
alive.delete(41002);
removeStaleReplayCopies(DIR, io);
assert.deepEqual([...files], OTHERS);
assert.deepEqual(logs, []);

// 消せない物があっても投げず、理由を1行出して残りを消す
const removed = [];
removeStaleReplayCopies(DIR, {
  ...io,
  list: () => [DEAD, LIVE],
  remove: (file) => {
    if (file.endsWith(DEAD)) throw new Error("EACCES: permission denied");
    removed.push(path.basename(file));
  },
});
assert.deepEqual(removed, [LIVE]);
assert.equal(logs.length, 1);
assert.match(logs[0], /41001\.har.*EACCES/);
assert.doesNotMatch(logs[0], /\n/);

// 置き場がまだ無いのは正常（黙る）。読めないのは理由を出す
const listThrowing = (code) => () => {
  throw Object.assign(new Error(code), { code });
};
logs.length = 0;
removeStaleReplayCopies(DIR, { ...io, list: listThrowing("ENOENT") });
assert.deepEqual(logs, []);
removeStaleReplayCopies(DIR, { ...io, list: listThrowing("EACCES") });
assert.equal(logs.length, 1);

console.log("ok: e2e の再生用コピーの片付け");
