/**
 * 窓口の land（window-pr.js）が、全部流すべき差分で e2e-shard が全件の組の数そろうまで入れないことを固定する（landE2eBlock）。外部接続なし。
 * - master の一覧で軽い組・0件の差分は、組の数を見ずに通す
 * - 全部流すべき差分は、e2e-shard が全部成功し、成功した組が origin/master の組の数以上のときだけ通す
 * - 一覧を読めない・組の分け方を読めないときは止める（判定できないものを通さない）
 * - 一覧の変更が免除の一覧から外すだけなら、手の関所と同じく軽い組で通す（#5528 が land だけで止まった）
 */
import assert from "node:assert/strict";
import { GATE_CONFIG_PATH } from "./e2e-scope.js";
import { landE2eBlock } from "./windowPrLandE2e.js";

const gateConfig = {
  allowedPathPatterns: ["^zz-light/"],
  e2eSkipPathPatterns: ["^zz-skip/"],
};
let gitCalls = 0;
let pairCalls = 0;
const io = (shards, pair = null) => ({
  prGateConfigs: () => {
    pairCalls++;
    return pair;
  },
  gh: () => {
    throw new Error("gh を呼ばない（CI の記録は読まない）");
  },
  git: (args) => {
    gitCalls++;
    assert.equal(args[0], "show");
    return shards === null
      ? null
      : JSON.stringify({ shards: Array.from({ length: shards }, () => ({})) });
  },
});
const ok = (k) => ({ name: `e2e-shard (${k})`, state: "SUCCESS" });
const e2e = { name: "e2e", state: "SUCCESS" };
const full3 = [e2e, ok(1), ok(2), ok(3)];
const block = (files, checks, shards = 3, config = gateConfig, pair = null) =>
  landE2eBlock({ pr: 7, files, checks, gateConfig: config, io: io(shards, pair) });
let n = 0;
const check = (name, fn) => {
  fn();
  n++;
  console.log(`[OK] ${name}`);
};

check("軽い組の差分は e2e-shard が無くても通し、組の数を読まない", () => {
  gitCalls = 0;
  assert.equal(block(["zz-light/a.html"], [e2e]), null);
  assert.equal(block(["zz-skip/a.md"], [e2e]), null);
  assert.equal(gitCalls, 0);
});

check("全部流すべき差分で、組が全件そろえば通す", () => {
  assert.equal(block(["src/x.jsx"], full3), null);
  assert.equal(block(["src/x.jsx"], [...full3, ok(1)]), null);
});

check("成功した組が全件より少なければ止める（同じ名前の重複は1組と数える）", () => {
  const r = block(["src/x.jsx"], [e2e, ok(1), ok(2), ok(2)]);
  assert.match(r, /成功した e2e-shard は 2 組/);
  assert.match(r, /全件は 3 組/);
});

check("全部流すべき差分で、組が skip・失敗なら止める", () => {
  const skipped = [e2e, ok(1), ok(2), { name: "e2e-shard (3)", state: "SKIPPED" }];
  assert.match(block(["src/x.jsx"], skipped), /全部の組が成功していません/);
  assert.match(block(["src/x.jsx"], [e2e]), /e2e-shard が無い/);
});

check("一覧を読めない・壊れているときは止める", () => {
  assert.match(block(["src/x.jsx"], full3, 3, null), /判定できません（origin\/master の一覧を読めない）/);
  assert.match(
    block(["zz-light/a.html"], [e2e], 3, { allowedPathPatterns: ["("] }),
    /判定できません/,
  );
});

check("組の分け方を読めないときは止める", () => {
  assert.match(block(["src/x.jsx"], full3, null), /確かめられません/);
});

const base = { ...gateConfig, internalLinkGrandfathered: ["a", "b", "c"] };
const removed = { ...base, internalLinkGrandfathered: ["b"] };
const article = [GATE_CONFIG_PATH, "zz-light/a.html"];

check("#5528 の形: 一覧の変更が免除から外すだけなら、組が無くても軽い組で通す", () => {
  gitCalls = 0;
  assert.equal(block(article, [e2e], 3, gateConfig, { base, head: removed }), null);
  assert.equal(gitCalls, 0);
});

check("一覧の変更が外すだけでない・読めないときは、全部流すべき差分として止める", () => {
  const added = { ...base, internalLinkGrandfathered: ["a", "b", "c", "d"] };
  const other = { ...removed, allowedPathPatterns: ["^zz-light/", "^src/"] };
  for (const pair of [{ base, head: added }, { base, head: other }, { base, head: base }, null])
    assert.match(block(article, [e2e], 3, gateConfig, pair), /全部の組が成功していません/);
  assert.equal(block(article, full3, 3, gateConfig, null), null);
});

check("一覧を変えない差分・一覧の外のパスがある差分では、分岐元と先頭の一覧を読まない", () => {
  pairCalls = 0;
  block(["zz-light/a.html"], [e2e]);
  assert.match(block([GATE_CONFIG_PATH, "src/x.jsx"], [e2e], 3, gateConfig, { base, head: removed }), /全部の組が成功していません/);
  assert.equal(pairCalls, 0);
});

console.log(`OK: land の E2E の範囲（${n}）`);
