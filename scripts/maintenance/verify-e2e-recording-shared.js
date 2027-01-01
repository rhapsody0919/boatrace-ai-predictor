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

const MARK = ".source-sha256";
const coded = (code) => Object.assign(new Error(code), { code });

function fakeIO(over = {}) {
  const present = new Set([path.join(SHARED, OLD)]);
  const marks = new Map();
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
    makeDir: (dir) => present.add(dir),
    read: (file) => marks.get(path.dirname(file)) ?? "",
    write: (file, text) => marks.set(path.dirname(file), text),
    move: (from, to) => {
      if (!present.has(from)) throw coded("ENOENT");
      if (present.has(to)) throw coded("ENOTEMPTY");
      present.delete(from);
      present.add(to);
      marks.set(to, marks.get(from));
      marks.delete(from);
    },
    removeTree: (target) => {
      calls.push(["remove", target]);
      present.delete(target);
      marks.delete(target);
    },
    run: (command, args) => {
      calls.push([command, ...args]);
      present.add(args.at(-1));
    },
    isAlive: () => true,
    log: (line) => logs.push(line),
    ...over,
  };
  const commands = () => calls.filter(([name]) => name !== "remove");
  return { io, calls, commands, logs, present, marks };
}
const unzip = (to) => ["unzip", "-q", ZIP, "-d", to];
const clone = ["/bin/cp", "-c", "-R", VERSION, PARTIAL];
const place = (io, shared = SHARED) =>
  placeRecording(ZIP, KEY, DEST, { shared, io });

// 初回は共有の版に展開して複製、2回目は複製だけ。複製と目印は置き場で作って rename で置く
{
  const { io, calls, commands, present, marks } = fakeIO();
  present.add(DEST);
  place(io);
  assert.deepEqual(commands(), [unzip(PARTIAL), clone]);
  assert.ok(present.has(VERSION) && present.has(DEST) && !present.has(PARTIAL));
  assert.equal(marks.get(DEST), `${KEY}\n`);
  assert.ok(!calls.some(([name, file]) => name === "remove" && file === DEST));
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
  const { io, commands, marks } = fakeIO(over);
  place(io, shared);
  assert.deepEqual(commands(), [unzip(DEST)]);
  assert.equal(marks.get(DEST), `${KEY}\n`);
}

// 複製の間に別の実行が dest を置いた: 目印が同じならそれを使い、違えばエラー（直に展開しない）
for (const [theirs, fails] of [
  [`${KEY}\n`, false],
  [`${OLD}\n`, true],
]) {
  const { io, commands, present, marks } = fakeIO();
  const run = io.run;
  io.run = (command, args) => {
    run(command, args);
    if (command !== "/bin/cp") return;
    present.add(DEST);
    marks.set(DEST, theirs);
  };
  if (fails) assert.throws(() => place(io), /違う録画/);
  else place(io);
  assert.equal(marks.get(DEST), theirs);
  assert.ok(!present.has(PARTIAL));
  assert.ok(
    !commands().some((call) => call[0] === "unzip" && call.at(-1) === DEST),
  );
}

// 複製に失敗したら、理由を1行出して展開する
{
  const { io, commands, logs } = fakeIO();
  const run = io.run;
  io.run = (command, args) => {
    run(command, args);
    if (command === "/bin/cp") throw new Error("EIO");
  };
  place(io);
  assert.deepEqual(commands().at(-1), unzip(DEST));
  assert.equal(logs.length, 1);
  assert.match(logs[0], /EIO/);
}

// 版の展開の失敗・容量不足・読み切れない失敗は、作業ツリーへ展開せずエラーで終える
for (const [failing, message, code] of [
  ["unzip", "Command failed: unzip"],
  ["/bin/cp", "cp: x: No space left on device"],
  ["/bin/cp", "Command failed: /bin/cp ENOBUFS", "ENOBUFS"],
]) {
  const { io, commands } = fakeIO();
  const run = io.run;
  io.run = (command, args) => {
    run(command, args);
    if (command === failing)
      throw Object.assign(new Error(message), code ? { code } : {});
  };
  assert.throws(() => place(io), new RegExp(message));
  assert.ok(
    !commands().some((call) => call[0] === "unzip" && call.at(-1) === DEST),
  );
}

assert.equal(sharedRecordings({ CI: "true" }, "darwin"), null);
assert.equal(sharedRecordings({}, "linux"), null);
assert.equal(
  sharedRecordings({ BOATAI_CACHE_DIR: "/x" }, "darwin"),
  path.join("/x", "recording"),
);

console.log("ok: E2E の録画の共有");
