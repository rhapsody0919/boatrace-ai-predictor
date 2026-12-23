/**
 * 窓口の land（window-pr.js）が、全部流すべき差分で e2e-shard が全件の組の数そろうまで入れないことを固定する（landE2eBlock）。外部接続なし。
 * - master の一覧で軽い組・0件の差分は、組の数を見ずに通す
 * - 全部流すべき差分は、e2e-shard が全部成功し、成功した組が origin/master の組の数以上のときだけ通す
 * - 一覧を読めない・組の分け方を読めないときは止める（判定できないものを通さない）
 */
import assert from "node:assert/strict";
import { SHARDS_FILE } from "../lib/e2eSelectionGate.js";
import { landE2eBlock } from "./windowPrRules.js";

const gateConfig = {
  allowedPathPatterns: ["^public/blog/"],
  e2eSkipPathPatterns: ["^docs/"],
};
let gitCalls = 0;
const io = (shards) => ({
  gh: () => {
    throw new Error("gh を呼ばない（CI の記録は読まない）");
  },
  git: (args) => {
    gitCalls++;
    assert.deepEqual(args, ["show", `origin/master:${SHARDS_FILE}`]);
    return shards === null
      ? null
      : JSON.stringify({ shards: Array.from({ length: shards }, () => ({})) });
  },
});
const ok = (k) => ({ name: `e2e-shard (${k})`, state: "SUCCESS" });
const e2e = { name: "e2e", state: "SUCCESS" };
const full3 = [e2e, ok(1), ok(2), ok(3)];
const block = (files, checks, shards = 3, config = gateConfig) =>
  landE2eBlock({ pr: 7, files, checks, gateConfig: config, io: io(shards) });
let n = 0;
const check = (name, fn) => {
  fn();
  n++;
  console.log(`[OK] ${name}`);
};

check("軽い組の差分は e2e-shard が無くても通し、組の数を読まない", () => {
  gitCalls = 0;
  assert.equal(block(["public/blog/a.html"], [e2e]), null);
  assert.equal(block(["docs/a.md"], [e2e]), null);
  assert.equal(gitCalls, 0);
});

check("全部流すべき差分で、組が全件そろえば通す", () => {
  assert.equal(block(["src/App.jsx"], full3), null);
  assert.equal(block(["src/App.jsx"], [...full3, ok(1)]), null);
});

check("成功した組が全件より少なければ止める（同じ名前の重複は1組と数える）", () => {
  const r = block(["src/App.jsx"], [e2e, ok(1), ok(2), ok(2)]);
  assert.match(r, /成功した e2e-shard は 2 組/);
  assert.match(r, /全件は 3 組/);
});

check("全部流すべき差分で、組が skip・失敗なら止める", () => {
  const skipped = [e2e, ok(1), ok(2), { name: "e2e-shard (3)", state: "SKIPPED" }];
  assert.match(block(["src/App.jsx"], skipped), /全部の組が成功していません/);
  assert.match(block(["src/App.jsx"], [e2e]), /e2e-shard が無い/);
});

check("一覧を読めない・壊れているときは止める", () => {
  assert.match(block(["src/App.jsx"], full3, 3, null), /判定できません（origin\/master の一覧を読めない）/);
  assert.match(
    block(["public/blog/a.html"], [e2e], 3, { allowedPathPatterns: ["("] }),
    /判定できません/,
  );
});

check("組の分け方を読めないときは止め、PR が分け方を変えるなら組の数は比べない", () => {
  assert.match(block(["src/App.jsx"], full3, null), /確かめられません/);
  assert.equal(block(["src/App.jsx", SHARDS_FILE], [e2e, ok(1)]), null);
});

console.log(`OK: land の E2E の範囲（${n}）`);
