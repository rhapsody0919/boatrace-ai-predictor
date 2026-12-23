#!/usr/bin/env node
/**
 * verify-e2e-select.js - PR の差分から E2E の spec を選ぶ純関数（scripts/lib/e2eSelect.js）が、判定できない物を full に倒し、触った src の spec だけを選ぶことを守る
 * （docs/design/e2e-selected-scope/design.md 2章）。小さな表を渡して呼ぶだけで、ファイル・git には触らない。
 */
import assert from "node:assert/strict";
import { nodeSrcSpecifiers, selectE2eSpecs } from "../lib/e2eSelect.js";
import { gatherSelectInputs } from "../lib/e2eSelectInputs.js";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const MAP = {
  generatedAt: "2026-12-21T00:00:00Z",
  sha: "abc",
  specs: {
    "a.spec.js": ["src/pages/A.jsx", "src/components/Shared.jsx"],
    "b.spec.js": ["src/pages/B.jsx", "src/components/Shared.jsx"],
    "c.spec.js": ["src/pages/C.jsx"],
    "d.spec.js": ["src/pages/D.jsx"],
    "e.spec.js": ["src/pages/E.jsx"],
  },
  always: ["own-context.spec.js"],
};
const pick = (changed, extra = {}) =>
  selectE2eSpecs({ changed, map: MAP, now: NOW, ...extra });

const cases = [];
const check = (name, fn) => cases.push([name, fn]);

check("触った src の spec と always だけを選ぶ", () => {
  const r = pick(["src/pages/A.jsx"]);
  assert.equal(r.scope, "selected");
  assert.deepEqual(r.specs, ["a.spec.js", "own-context.spec.js"]);
});
check("docs と verify は数えない", () => {
  const r = pick([
    "docs/x.md",
    "scripts/maintenance/verify-x.js",
    "src/pages/C.jsx",
  ]);
  assert.deepEqual(r.specs, ["c.spec.js", "own-context.spec.js"]);
});
check("変えた spec そのものを流す", () => {
  assert.ok(pick(["e2e/new.spec.js"]).specs.includes("new.spec.js"));
});
check("直に import するファイルの spec も足す（定数だけ読む画面）", () => {
  const r = pick(["src/data/cols.js"], {
    nodeImports: { "e.spec.js": ["src/data/cols.js"] },
    importers: { "src/data/cols.js": ["src/pages/D.jsx"] },
  });
  assert.deepEqual(r.specs, ["d.spec.js", "e.spec.js", "own-context.spec.js"]);
});
check("Node 側で読む src は表に足して引く", () => {
  const r = pick(["src/pure/x.js"], {
    nodeImports: { "c.spec.js": ["src/pure/x.js"] },
  });
  assert.deepEqual(r.specs, ["c.spec.js", "own-context.spec.js"]);
});
check("常に流す入口を足す", () => {
  assert.ok(
    pick(["src/pages/C.jsx"], {
      mustRun: ["smoke/top.spec.js"],
    }).specs.includes("smoke/top.spec.js"),
  );
});

const fullCases = [
  ["表が無い", { map: null }, ["src/pages/A.jsx"]],
  [
    "表が2日超",
    { map: { ...MAP, generatedAt: "2026-12-18T00:00:00Z" } },
    ["src/pages/A.jsx"],
  ],
  [
    "表の時刻が未来",
    { map: { ...MAP, generatedAt: "2026-12-22T00:00:00Z" } },
    ["src/pages/A.jsx"],
  ],
  ["表に無い src", {}, ["src/pages/New.jsx"]],
  ["CSS", {}, ["src/pages/A.css"]],
  ["訳の JSON", {}, ["src/locales/ja/common.json"]],
  ["styles の下（全体に効く）", {}, ["src/styles/zz-not-a-file.js"]],
  ["e2e の補助", {}, ["e2e/fixtures.js"]],
  ["組の分け方", {}, ["e2e/shards.json"]],
  ["vercel.json", {}, ["vercel.json"]],
  ["api", {}, ["api/x.js"]],
  ["scripts/lib", {}, ["scripts/lib/x.js"]],
  ["半分を超える", {}, ["src/components/Shared.jsx", "src/pages/C.jsx"]],
  [
    "表の後に新しく読むようになった",
    {
      importers: { "src/pages/C.jsx": ["src/pages/A.jsx"] },
      changedSinceMap: ["src/pages/A.jsx"],
    },
    ["src/pages/C.jsx"],
  ],
];
for (const [name, extra, changed] of fullCases) {
  check(`full に倒す: ${name}`, () => {
    const r = pick(changed, extra);
    assert.equal(r.scope, "full", JSON.stringify(r));
    assert.deepEqual(r.specs, []);
    assert.ok(r.reasons.length > 0);
  });
}

check("Node 側の src の指定を拾う", () => {
  const text = `import { a } from "../src/pure/a.js";\nimport b from '../../src/x';\nconst m = await loadSrc("/src/utils/share.js");\nimport c from "./helpers.js";`;
  assert.deepEqual(nodeSrcSpecifiers(text).sort(), [
    "../../src/x",
    "../src/pure/a.js",
    "/src/utils/share.js",
  ]);
});

check("full に倒す: 差分が空", () => {
  const r = pick([]);
  assert.equal(r.scope, "full");
  assert.deepEqual(r.reasons, ["差分が空"]);
});
check("消した spec は選ばない（今の一覧を渡したとき）", () => {
  const specFiles = ["a.spec.js", "c.spec.js", "own-context.spec.js"];
  assert.deepEqual(
    pick(["e2e/gone.spec.js", "src/pages/C.jsx"], { specFiles }).specs,
    ["c.spec.js", "own-context.spec.js"],
  );
  // 表に残った消えた spec（b）も外す
  assert.deepEqual(pick(["src/components/Shared.jsx"], { specFiles }).specs, [
    "a.spec.js",
    "own-context.spec.js",
  ]);
});
check("docs は spec が読む物だけ、その spec を選ぶ", () => {
  const nodeImports = { "c.spec.js": ["docs/charts/x.json"] };
  assert.deepEqual(pick(["docs/charts/x.json"], { nodeImports }).specs, [
    "c.spec.js",
    "own-context.spec.js",
  ]);
  assert.deepEqual(
    pick(["docs/other.md", "src/pages/D.jsx"], { nodeImports }).specs,
    ["d.spec.js", "own-context.spec.js"],
  );
});
check("spec が文字で読む docs を拾う", () => {
  assert.deepEqual(
    nodeSrcSpecifiers(`const p = path.join(dir, "../docs/charts/x.json");`),
    ["../docs/charts/x.json"],
  );
});
check("材料: Node 側の閉包・直の import・入口の spec", () => {
  const files = {
    "/proj/e2e/n.spec.js": `import { f } from "../src/pure/f.js";\nconst d = "../docs/c.json";`,
    "/proj/src/pure/f.js": `import { g } from "./g.js";`,
    "/proj/src/pure/g.js": "export const g = 1;",
    "/proj/docs/c.json": "{}",
    "/proj/src/pages/P.jsx": `import { K } from "../data/k.js";`,
    "/proj/src/data/k.js": "export const K = 1;",
  };
  const io = { isFile: (p) => p in files, read: (p) => files[p] };
  const r = gatherSelectInputs("/proj", {
    io,
    specs: ["n.spec.js"],
    srcFiles: ["/proj/src/pages/P.jsx", "/proj/src/data/k.js"],
  });
  assert.deepEqual(r.nodeImports, {
    "n.spec.js": ["docs/c.json", "src/pure/f.js", "src/pure/g.js"],
  });
  assert.deepEqual(r.importers, { "src/data/k.js": ["src/pages/P.jsx"] });
  assert.deepEqual(r.specFiles, ["n.spec.js"]);
  assert.ok(r.mustRun.length > 0);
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
  console.error(`verify-e2e-select: ${failed}/${cases.length} 件が落ちた`);
  process.exit(1);
}
console.log(`verify-e2e-select: ${cases.length} 件 OK`);
