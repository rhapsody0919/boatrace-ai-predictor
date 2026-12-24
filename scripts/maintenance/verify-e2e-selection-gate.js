#!/usr/bin/env node
/**
 * verify-e2e-selection-gate.js - 手のマージで、CI が絞った E2E が選び直した spec を全部含むか（⊆）・全部流す差分で組の数がそろうかを止める判定（scripts/lib/e2eSelectionGate.js）を守る
 * （docs/design/e2e-selected-scope/design.md 2.2）。gh・git・artifact は偽物を渡し、木はメモリの中に置く（ファイルに書かない）。
 */
import assert from "node:assert/strict";
import {
  checkE2eSelection,
  expectedShardCount,
  guardIo,
  judgeE2eSelection,
  SHARDS_FILE,
} from "../lib/e2eSelectionGate.js";
import { gatherSelectInputs } from "../lib/e2eSelectInputs.js";

const cases = [];
const check = (name, fn) => cases.push([name, fn]);
const shard = (n, state = "SUCCESS") => ({ name: `e2e-shard (${n})`, state });
const eight = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => shard(n));
const sel = (specs) => ({ scope: "selected", specs, reasons: [] });
const ci = (specs) => ({
  scope: "selected",
  specs,
  mapSha: "m1",
  mapRunId: 7,
  decidedAt: "2026-12-23T03:00:00Z",
});

check("全部流す差分で組の数がそろえば通す", () => {
  assert.equal(
    judgeE2eSelection("1", {
      ci: null,
      mine: null,
      checks: eight,
      expectedShards: 8,
    }),
    null,
  );
});
check("全部流す差分で組が欠ければ止める（記録が無いとき）", () => {
  const r = judgeE2eSelection("1", {
    ci: null,
    mine: null,
    checks: eight.slice(0, 6),
    expectedShards: 8,
  });
  assert.equal(r?.decision, "deny");
});
check("CI の記録が full でも組の数を見る・同じ組の名は1回に数える", () => {
  const r = judgeE2eSelection("1", {
    ci: { scope: "full" },
    mine: null,
    checks: [shard(1), shard(1)],
    expectedShards: 2,
  });
  assert.equal(r?.decision, "deny");
});
check("分け方を変える PR は組の数を比べない", () => {
  assert.equal(
    judgeE2eSelection("1", {
      ci: null,
      mine: null,
      checks: [shard(1)],
      expectedShards: null,
    }),
    null,
  );
});
check("絞った CI が選び直しを全部含めば通す", () => {
  assert.equal(
    judgeE2eSelection("1", {
      ci: ci(["a.spec.js", "b.spec.js"]),
      mine: sel(["a.spec.js"]),
      checks: [],
      expectedShards: 8,
    }),
    null,
  );
});
check("選び直しに CI が流さなかった spec があれば止める", () => {
  const r = judgeE2eSelection("1", {
    ci: ci(["a.spec.js"]),
    mine: sel(["a.spec.js", "c.spec.js"]),
    checks: [],
    expectedShards: 8,
  });
  assert.equal(r?.decision, "deny");
  assert.match(r.reason, /c\.spec\.js/);
});
check("選び直すと全部流すべきなら止める", () => {
  const r = judgeE2eSelection("1", {
    ci: ci(["a.spec.js"]),
    mine: { scope: "full", specs: [], reasons: ["表に無い src"] },
    checks: [],
    expectedShards: 8,
  });
  assert.match(r?.reason ?? "", /表に無い src/);
});
check("読めない範囲の記録は止める", () => {
  assert.equal(
    judgeE2eSelection("1", {
      ci: { scope: "x" },
      mine: null,
      checks: eight,
      expectedShards: 8,
    })?.decision,
    "deny",
  );
});
check("組の数は origin/master の shards.json から", () => {
  const git = () => JSON.stringify({ shards: [{}, {}, {}] });
  assert.equal(expectedShardCount(["src/a.js"], { git }), 3);
  assert.equal(expectedShardCount([SHARDS_FILE], { git }), null);
});

// 読み取りまで通す: 木はメモリの中（gatherSelectInputs に偽の fs を渡す）、artifact は偽の download が返す
// 常に流す入口（MUST_RUN）とほかの spec も置き、選んだ数が半分の線を超えないようにする
const OTHERS = [
  "smoke/home.spec.js",
  "smoke/race-detail-basic-1.spec.js",
  "today-ai-picks.spec.js",
  "my-dashboard-add.spec.js",
  ...Array.from({ length: 10 }, (_, i) => `x${i}.spec.js`),
];
const SPECS = ["a.spec.js", "c.spec.js", ...OTHERS];
const tree = {
  ...Object.fromEntries(
    SPECS.map((f) => [`/proj/e2e/${f}`, "test('x', () => {});"]),
  ),
  "/proj/src/pages/A.jsx": "export default 1;",
  "/proj/src/pages/C.jsx": "export default 1;",
};
const fs = { isFile: (p) => p in tree, read: (p) => tree[p] };
const inputs = () =>
  gatherSelectInputs("/proj", {
    io: fs,
    specs: SPECS,
    srcFiles: ["/proj/src/pages/A.jsx", "/proj/src/pages/C.jsx"],
  });
const MAP = {
  sha: "m1",
  generatedAt: "2026-12-23T02:00:00Z",
  specs: {
    "a.spec.js": ["src/pages/A.jsx"],
    "c.spec.js": ["src/pages/C.jsx"],
    ...Object.fromEntries(OTHERS.map((f) => [f, ["src/pages/X.jsx"]])),
  },
  always: [],
};
const fakeIo = (record, { runList = "51", map = MAP } = {}) => ({
  inputs,
  git: (args) =>
    args[0] === "show" ? JSON.stringify({ shards: [{}, {}] }) : "",
  gh: (args) => (args[0] === "pr" ? "abc" : runList),
  download: (runId, name) => (name === "e2e-selection" ? record : map),
});
check("記録の無い実行（段 C より前）は組の数だけを見る", () => {
  assert.equal(
    checkE2eSelection(
      "1",
      ["src/pages/A.jsx"],
      [shard(1), shard(2)],
      fakeIo(null),
      { readCi: true },
    ),
    null,
  );
  assert.equal(
    checkE2eSelection("1", ["src/pages/A.jsx"], [shard(1)], fakeIo(null), {
      readCi: true,
    })?.decision,
    "deny",
  );
});
check("表で選び直して ⊆ を見る", () => {
  assert.equal(
    checkE2eSelection(
      "1",
      ["src/pages/A.jsx"],
      [],
      fakeIo(ci(["a.spec.js", ...OTHERS.slice(0, 4)])),
      { readCi: true },
    ),
    null,
  );
  assert.equal(
    checkE2eSelection(
      "1",
      ["src/pages/C.jsx"],
      [],
      fakeIo(ci(["a.spec.js", ...OTHERS.slice(0, 4)])),
      { readCi: true },
    )?.decision,
    "deny",
  );
});
check("表の sha が記録と違えば止める", () => {
  const r = checkE2eSelection(
    "1",
    ["src/pages/A.jsx"],
    [],
    fakeIo(ci(["a.spec.js", ...OTHERS.slice(0, 4)]), {
      map: { ...MAP, sha: "zz" },
    }),
    { readCi: true },
  );
  assert.match(r?.reason ?? "", /sha/);
});
check("既定（段 D より前）は CI の記録を読まず、gh を呼ばない", () => {
  const calls = [];
  const io = { ...fakeIo(ci(["a.spec.js"])), gh: (a) => (calls.push(a), "51") };
  assert.equal(
    checkE2eSelection("1", ["src/pages/C.jsx"], [shard(1), shard(2)], io),
    null,
  );
  assert.deepEqual(calls, []);
  assert.equal(
    checkE2eSelection("1", ["src/pages/C.jsx"], [shard(1)], io)?.decision,
    "deny",
  );
});
check("gh で実行を読めなければ止める（記録なしと取り違えない）", () => {
  assert.equal(
    checkE2eSelection(
      "1",
      ["src/pages/A.jsx"],
      [shard(1), shard(2)],
      fakeIo(null, { runList: null }),
      { readCi: true },
    )?.decision,
    "deny",
  );
});
check("artifact が無いときだけ記録なし（null）、一覧・中身を読めなければ例外", () => {
  const calls = [];
  const dl = (listed, got) =>
    guardIo({
      gh: (args) => {
        calls.push(args[0]);
        return args[0] === "api" ? listed : got;
      },
      git: () => null,
      root: "/proj",
    }).download("51", "e2e-selection");
  assert.equal(dl("0", "x"), null);
  assert.deepEqual(calls, ["api"]);
  assert.throws(() => dl(null, "x"), /一覧を gh で読めない/);
  assert.throws(() => dl("oops", "x"), /一覧を gh で読めない/);
  assert.throws(() => dl("1", null), /落とせない/);
});

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL ${name}: ${e.message}`);
  }
}
if (failed > 0) {
  console.error(
    `verify-e2e-selection-gate: ${failed}/${cases.length} 件が落ちた`,
  );
  process.exit(1);
}
console.log(`verify-e2e-selection-gate: ${cases.length} 件 OK`);
