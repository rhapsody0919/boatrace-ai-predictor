#!/usr/bin/env node
/**
 * 作業ツリーの依存は共有の版から複製し（symlink・hardlink を使わない）、使えない時は普通の npm ci、古い版だけを片付ける。
 *
 * ファイルは作らない・消さない。ファイル操作を偽物に差し替えて、呼ぶ順と残る物を確かめる。
 */

import assert from "node:assert/strict";
import path from "node:path";
import {
  isStale,
  publishVersion,
  pruneVersions,
  sharedRoot,
  UNUSED_DAYS,
} from "./shared-cache.js";
import {
  depsKey,
  installDeps,
  invokedDirectly,
  MANIFESTS,
} from "./worktree-deps.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const REPO = path.join("/w", "tree");
const ROOT = path.join("/cache", "deps");
const [A, B, C] = ["a", "b", "c"].map((letter) => letter.repeat(64));
const under = (file, dir) => file === dir || file.startsWith(dir + path.sep);

/** パス → { at: 更新時刻, text } の偽の置き場 */
function fakeIO(seed = {}, over = {}) {
  const files = new Map(
    Object.entries(seed).map(([file, value]) => [file, { at: NOW, ...value }]),
  );
  const commands = [];
  const logs = [];
  const add = (file, value = {}) => {
    for (let dir = path.dirname(file); dir !== path.dirname(dir);) {
      if (!files.has(dir)) files.set(dir, { at: NOW });
      dir = path.dirname(dir);
    }
    files.set(file, { at: NOW, ...value });
  };
  const copyTree = (from, to) => {
    for (const [file, value] of [...files])
      if (under(file, from)) add(to + file.slice(from.length), { ...value });
  };
  const removeTree = (target) => {
    for (const file of [...files.keys()])
      if (under(file, target)) files.delete(file);
  };
  const io = {
    platform: "darwin",
    arch: "arm64",
    nodeVersion: "v24.0.0",
    pid: 500,
    now: () => NOW,
    exists: (file) => files.has(file),
    read: (file) => files.get(file)?.text ?? "",
    put: (from, to) => add(to, { ...files.get(from) }),
    list: (dir) =>
      [...files.keys()]
        .filter((file) => path.dirname(file) === dir)
        .map((file) => path.basename(file)),
    modifiedAt: (file) => files.get(file).at,
    touch: (file) => (files.get(file).at = NOW),
    device: () => 1,
    makeDir: (dir) => add(dir),
    move: (from, to) => {
      if (files.has(to)) throw new Error("ENOTEMPTY");
      copyTree(from, to);
      removeTree(from);
    },
    removeTree,
    run: (command, args, cwd) => {
      commands.push([command, ...args, ...(cwd ? [`@${cwd}`] : [])]);
      if (command === "npm") {
        for (const name of ["pkg/index.js", ".cache/x", ".vite/y"])
          add(path.join(cwd, "node_modules", name), { text: name });
      } else copyTree(args.at(-2), args.at(-1));
    },
    isAlive: (pid) => pid === 500,
    log: (line) => logs.push(line),
    ...over,
  };
  return { io, files, commands, logs, add };
}

const [PACKAGE, LOCK] = MANIFESTS.map((name) => path.join(REPO, name));
const manifests = () => ({
  [REPO]: {},
  [PACKAGE]: { text: "{}" },
  [LOCK]: { text: "lock-1" },
});
const modules = path.join(REPO, "node_modules");
const install = (io, options) =>
  installDeps(REPO, { root: ROOT, io, ...options });

// 初回は置き場で npm ci してから複製。キャッシュは版に入れない
{
  const { io, files, commands, add } = fakeIO(manifests());
  assert.equal(install(io), "cloned");
  const key = depsKey(REPO, false, io);
  const version = path.join(ROOT, key);
  assert.deepEqual(commands, [
    ["npm", "ci", "--prefer-offline", `@${version}.tmp-500`],
    [
      "/bin/cp",
      "-c",
      "-R",
      path.join(version, "node_modules"),
      path.join(REPO, "node_modules.tmp-500"),
    ],
  ]);
  assert.ok(files.has(path.join(modules, "pkg", "index.js")));
  assert.ok(!files.has(path.join(modules, ".cache")));
  assert.ok(!files.has(path.join(modules, ".vite")));
  assert.ok(!files.has(`${version}.tmp-500`));
  assert.ok(!files.has(path.join(REPO, "node_modules.tmp-500")));

  // 作業ツリーへの書き足し・削除は版に届かない
  add(path.join(modules, "pkg", "local.js"));
  io.removeTree(path.join(modules, "pkg", "index.js"));
  assert.ok(files.has(path.join(version, "node_modules", "pkg", "index.js")));
  assert.ok(!files.has(path.join(version, "node_modules", "pkg", "local.js")));

  // 2回目（node_modules がある）は何もしない
  commands.length = 0;
  assert.equal(install(io), "exists");
  assert.deepEqual(commands, []);

  // 別の作業ツリーは npm ci をせず複製だけ
  io.removeTree(modules);
  assert.equal(install(io), "cloned");
  assert.deepEqual(
    commands.map(([command]) => command),
    ["/bin/cp"],
  );
}

// lock・Node の版・入れ方が違えば別の版
{
  const { io, files } = fakeIO(manifests());
  const base = depsKey(REPO, false, io);
  assert.notEqual(depsKey(REPO, true, io), base);
  assert.notEqual(depsKey(REPO, false, { ...io, nodeVersion: "v25" }), base);
  files.get(LOCK).text = "lock-2";
  assert.notEqual(depsKey(REPO, false, io), base);
}

// macOS でない・別のボリューム・複製の失敗は、作業ツリーで普通の npm ci
for (const [over, expected] of [
  [{ platform: "linux" }, /macOS でない/],
  [{ device: (dir) => (dir === ROOT ? 1 : 2) }, /同じボリュームでない/],
  [
    {
      move: () => {
        throw new Error("EXDEV");
      },
    },
    /EXDEV/,
  ],
]) {
  const { io, commands, logs, files } = fakeIO(manifests(), over);
  assert.equal(install(io, { ignoreScripts: true }), "npm-ci");
  assert.deepEqual(commands.at(-1), [
    "npm",
    "ci",
    "--prefer-offline",
    "--ignore-scripts",
    `@${REPO}`,
  ]);
  assert.match(logs.join("\n"), expected);
  assert.ok(![...files.keys()].some((file) => file.includes(".tmp-")));
}

// 置き場の npm ci の失敗と容量不足は、作業ツリーで npm ci をせずエラーで終える
const failOn = (name, message, code) => (seed) => {
  const fake = fakeIO(seed);
  const run = fake.io.run;
  fake.io.run = (command, args, cwd) => {
    run(command, args, cwd);
    if (command === name)
      throw Object.assign(new Error(message), code ? { code } : {});
  };
  return fake;
};
for (const [make, expected] of [
  [failOn("npm", "Command failed: npm ci"), /npm ci/],
  [failOn("/bin/cp", "cp: x: No space left on device"), /No space/],
  [failOn("/bin/cp", "disk full", "ENOSPC"), /disk full/],
  [failOn("/bin/cp", "Command failed: /bin/cp ENOBUFS", "ENOBUFS"), /ENOBUFS/],
]) {
  const { io, commands } = make(manifests());
  assert.throws(() => install(io), expected);
  assert.ok(!commands.some((command) => command.at(-1) === `@${REPO}`));
}

// 複製の間に別の実行が node_modules を置いたら、npm ci で消さない
{
  const { io, commands, add } = fakeIO(manifests(), {
    move: (from) => {
      if (!from.startsWith(REPO)) return;
      add(path.join(modules, "theirs"));
      throw new Error("ENOTEMPTY");
    },
  });
  // 版はもう置き場にある（作業ツリーへの rename の所で、別の実行に先を越される）
  add(path.join(ROOT, depsKey(REPO, false, io), "node_modules", "pkg"));
  assert.equal(install(io), "exists");
  assert.ok(!commands.some(([command]) => command === "npm"));
  assert.ok(io.exists(path.join(modules, "theirs")));
}

// symlink を通ったパスで呼ばれても動く
const realpath = (file) => file.replace("/tmp/", "/private/tmp/");
assert.equal(invokedDirectly("/tmp/a.js", "/private/tmp/a.js", realpath), true);
assert.equal(
  invokedDirectly("/tmp/b.js", "/private/tmp/a.js", realpath),
  false,
);
assert.equal(invokedDirectly(undefined, "/private/tmp/a.js", realpath), false);

// 同時に走った別の実行が先に置いたら、それを使う
{
  const { io, files, add } = fakeIO({ [ROOT]: {} });
  const version = path.join(ROOT, A);
  publishVersion(ROOT, A, () => add(path.join(version, "theirs")), io);
  assert.ok(files.has(path.join(version, "theirs")));
  assert.ok(!files.has(`${version}.tmp-500`));
  assert.throws(
    () =>
      publishVersion(
        ROOT,
        B,
        () => {
          throw new Error("npm の失敗");
        },
        io,
      ),
    /npm の失敗/,
  );
  assert.ok(!files.has(path.join(ROOT, B)));
}

// 消すのは、今の版でなく長く使われていない版と、持ち主が終わった書きかけだけ
{
  const rules = { keep: A, now: NOW, isAlive: (pid) => pid === 500 };
  const old = NOW - (UNUSED_DAYS + 1) * DAY;
  const recent = NOW - (UNUSED_DAYS - 1) * DAY;
  assert.equal(isStale(B, old, rules), true);
  assert.equal(isStale(`${B}.zip`, old, rules), true);
  assert.equal(isStale(B, recent, rules), false);
  assert.equal(isStale(A, old, rules), false);
  assert.equal(isStale(`${C}.tmp-501`, recent, rules), true);
  assert.equal(isStale(`${C}.zip.501.tmp`, recent, rules), true);
  assert.equal(isStale(`${C}.tmp-500`, old, rules), false);
  const others = ["notes.txt", "node_modules", "a".repeat(63), `${B}.bak`];
  for (const name of others) assert.equal(isStale(name, old, rules), false);

  const seed = Object.fromEntries(
    [A, B, `${C}.tmp-501`, ...others].map((name) => [
      path.join(ROOT, name),
      { at: old },
    ]),
  );
  const { io, logs } = fakeIO({ [ROOT]: {}, ...seed });
  pruneVersions(ROOT, A, io);
  assert.deepEqual(io.list(ROOT).sort(), [A, ...others].sort());
  assert.deepEqual(logs, []);

  const failing = fakeIO(
    { [ROOT]: {}, [path.join(ROOT, B)]: { at: old } },
    {
      move: () => {
        throw new Error("EACCES");
      },
    },
  );
  pruneVersions(ROOT, A, failing.io);
  assert.equal(failing.logs.length, 1);
}

assert.equal(
  sharedRoot("deps", {}, "/h"),
  path.join("/h", ".cache", "boatai", "deps"),
);
assert.equal(
  sharedRoot("deps", { BOATAI_CACHE_DIR: "/x" }, "/h"),
  path.join("/x", "deps"),
);

console.log("ok: 作業ツリーの依存の複製");
