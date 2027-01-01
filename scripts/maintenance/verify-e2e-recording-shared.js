#!/usr/bin/env node
/**
 * E2E の録画は、手元の macOS では共有の版を1回だけ展開して複製し、CI・macOS 以外・複製できない時は作業ツリーへ直に展開する。
 *
 * ファイルは作らない・消さない。ファイル操作を偽物に差し替えて、呼ぶ順を確かめる。
 */

import assert from "node:assert/strict";
import path from "node:path";
import { placeRecording, sharedRecordings } from "./e2e-recording-fetch.js";

const SHARED = path.join("/cache", "recording");
const DEST = path.join("/w", "tree", "e2e", "recordings");
const KEY = "a".repeat(64);
const OLD = "b".repeat(64);
const ZIP = path.join(SHARED, `${KEY}.zip`);
const VERSION = path.join(SHARED, KEY);
const PARTIAL = `${VERSION}.tmp-500`;

function fakeIO(over = {}) {
  const present = new Set([path.join(SHARED, OLD)]);
  const calls = [];
  const logs = [];
  const io = {
    platform: "darwin",
    pid: 500,
    now: () => 100 * 24 * 60 * 60 * 1000,
    exists: (file) => present.has(file),
    list: () => [...present].map((file) => path.basename(file)),
    modifiedAt: () => 0,
    touch: () => {},
    device: () => 1,
    makeDir: (dir) => calls.push(["make", dir]),
    move: (from, to) => {
      present.delete(from);
      present.add(to);
    },
    removeTree: (target) => {
      calls.push(["remove", target]);
      present.delete(target);
    },
    run: (command, args) => calls.push([command, ...args]),
    isAlive: () => true,
    log: (line) => logs.push(line),
    ...over,
  };
  const commands = () =>
    calls.filter(([name]) => !["make", "remove"].includes(name));
  return { io, calls, commands, logs, present };
}
const unzip = (to) => ["unzip", "-q", ZIP, "-d", to];
const clone = ["/bin/cp", "-c", "-R", VERSION, DEST];
const place = (io, shared = SHARED) =>
  placeRecording(ZIP, KEY, DEST, { shared, io });

// 初回は共有の版に展開して複製、2回目は複製だけ。版へは展開の後に何も書かない
{
  const { io, calls, commands, present } = fakeIO();
  place(io);
  assert.deepEqual(commands(), [unzip(PARTIAL), clone]);
  assert.ok(calls.some(([name, file]) => name === "remove" && file === DEST));
  assert.ok(present.has(VERSION));
  // 今の版でなく長く使われていない版は片付く
  assert.ok(!present.has(path.join(SHARED, OLD)));
  calls.length = 0;
  place(io);
  assert.deepEqual(commands(), [clone]);
}

// 共有を使わない・macOS でない・別のボリュームは、作業ツリーへ直に展開
for (const [over, shared] of [
  [{}, null],
  [{ platform: "linux" }, SHARED],
  [{ device: (dir) => (dir === SHARED ? 1 : 2) }, SHARED],
]) {
  const { io, commands } = fakeIO(over);
  place(io, shared);
  assert.deepEqual(commands(), [unzip(DEST)]);
}

// 複製に失敗したら、理由を1行出して展開する
{
  const { io, commands, logs } = fakeIO();
  const run = io.run;
  io.run = (command, args) => {
    run(command, args);
    if (command === "/bin/cp") throw new Error("ENOSPC");
  };
  place(io);
  assert.deepEqual(commands().at(-1), unzip(DEST));
  assert.equal(logs.length, 1);
  assert.match(logs[0], /ENOSPC/);
}

// 版の展開の失敗と容量不足は、作業ツリーへ展開せずエラーで終える
for (const [failing, message] of [
  ["unzip", "Command failed: unzip"],
  ["/bin/cp", "cp: x: No space left on device"],
]) {
  const { io, commands } = fakeIO();
  const run = io.run;
  io.run = (command, args) => {
    run(command, args);
    if (command === failing) throw new Error(message);
  };
  assert.throws(() => place(io), new RegExp(message));
  assert.ok(
    !commands().some((call) => call.at(-1) === DEST && call[0] === "unzip"),
  );
}

assert.equal(sharedRecordings({ CI: "true" }, "darwin"), null);
assert.equal(sharedRecordings({}, "linux"), null);
assert.equal(
  sharedRecordings({ BOATAI_CACHE_DIR: "/x" }, "darwin"),
  path.join("/x", "recording"),
);

console.log("ok: E2E の録画の共有");
