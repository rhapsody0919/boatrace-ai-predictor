#!/usr/bin/env node
/**
 * verify-e2e-select-css-i18n.js - E2E の spec を選ぶ関数が、CSS・訳のキー・新しい src を引けないとき full に倒し、引けるときは使った spec を落とさないことを守る
 * （docs/design/e2e-selected-scope/design.md 8章、段 A3）。小さな表を渡して呼ぶだけで、ファイル・git には触らない。
 */
import assert from "node:assert/strict";
import {
  changedLocaleKeys,
  cssChange,
  selectE2eSpecs,
} from "../lib/e2eSelect.js";
import { gatherDiffInputs } from "../lib/e2eSelectInputs.js";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const MAP = {
  generatedAt: "2026-12-21T00:00:00Z",
  sha: "abc",
  specs: {
    "a.spec.js": ["src/pages/A.jsx"],
    "b.spec.js": ["src/pages/B.jsx"],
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

// 段 A3: CSS・訳・新しい src は、表の横の記録と差分の中身が揃うときだけ選ぶ
const SIDE = {
  ...MAP,
  cssFiles: {
    "a.spec.js": ["src/pages/A.css"],
    "b.spec.js": ["src/pages/B.css"],
    "c.spec.js": [],
    "d.spec.js": [],
    "e.spec.js": [],
  },
  i18nKeys: {
    "a.spec.js": ["race.title"],
    "b.spec.js": ["venue.list"],
    "c.spec.js": [],
    "d.spec.js": [],
    "e.spec.js": [],
  },
};
const JA = "src/locales/ja/common.json";
const side = (changed, extra) => pick(changed, { map: SIDE, ...extra });

check("CSS: 使った spec と、頭のクラスを定義する他の CSS の spec", () => {
  const r = side(["src/pages/A.css"], {
    cssChanges: { "src/pages/A.css": { heads: ["shared"] } },
    cssOwners: { shared: ["src/pages/B.css"] },
  });
  assert.deepEqual(r.specs, ["a.spec.js", "b.spec.js", "own-context.spec.js"]);
});
check("CSS: 効く範囲を絞れない変更は full", () => {
  for (const [base, head] of [
    ["", "h2 { color: red }"],
    ["", ":root { --x: 1 }"],
    [".a{}", ".a{} .b, * { margin: 0 }"],
    ["", "@keyframes k { from { opacity: 0 } }"],
    ["", '@import "./x.css";'],
    ["", ".a { color: red"],
  ])
    assert.ok(cssChange(base, head).full, head);
  assert.deepEqual(
    cssChange(
      ".a .b { color: red } .c{}",
      "@media (min-width: 1px) { .d > p { x: 1 } } .a .b { color: blue } .c{}",
    ).heads.sort(),
    ["a", "d"],
  );
  const r = side(["src/pages/A.css"], {
    cssChanges: { "src/pages/A.css": { full: "x" } },
  });
  assert.equal(r.scope, "full");
});
check("CSS: 使う spec が分からないファイルは full", () => {
  const r = side(["src/pages/Z.css"], {
    cssChanges: { "src/pages/Z.css": { heads: ["z"] } },
  });
  assert.equal(r.scope, "full");
});
check("訳: 変えたキーを使った spec（複数形は外し、親は前方一致）", () => {
  assert.deepEqual(
    changedLocaleKeys(
      '{"race":{"title":"a","n_one":"b"},"x":"y"}',
      '{"race":{"title":"A","n_one":"B"},"x":"y"}',
    ),
    ["race.title", "race.n"],
  );
  const r = side([JA], { localeKeys: { [JA]: ["venue.list.head"] } });
  assert.deepEqual(r.specs, ["b.spec.js", "own-context.spec.js"]);
});
check("訳: 足したキーは同じ親を使った spec、親も無ければ full", () => {
  assert.deepEqual(
    side([JA], { localeKeys: { [JA]: ["race.added"] } }).specs,
    ["a.spec.js", "own-context.spec.js"],
  );
  assert.equal(
    side([JA], { localeKeys: { [JA]: ["brand.new"] } }).scope,
    "full",
  );
});
check("新しい src は読む側の spec（新しい読み手は先へたどる）", () => {
  const r = pick(["src/pure/new.js"], {
    added: ["src/pure/new.js", "src/pure/mid.js"],
    importers: {
      "src/pure/new.js": ["src/pure/mid.js"],
      "src/pure/mid.js": ["src/pages/C.jsx"],
    },
  });
  assert.deepEqual(r.specs, ["c.spec.js", "own-context.spec.js"]);
});
check("新しい src: 読み手が無い・表に無い読み手があれば full", () => {
  for (const importers of [
    {},
    { "src/pure/new.js": ["src/pages/C.jsx", "src/pages/Unknown.jsx"] },
  ]) {
    const r = pick(["src/pure/new.js"], {
      added: ["src/pure/new.js"],
      importers,
    });
    assert.equal(r.scope, "full", JSON.stringify(r));
  }
});
check("差分の中身の材料: 足したファイル・訳のキー・CSS", () => {
  const base = { [JA]: '{"a":{"b":"1"}}', "src/x.css": ".x{}" };
  const head = {
    [JA]: '{"a":{"b":"2"}}',
    "src/x.css": ".x{y:1}",
    "src/new.js": "",
  };
  const r = gatherDiffInputs([JA, "src/x.css", "src/new.js"], {
    base: (f) => base[f] ?? null,
    head: (f) => head[f] ?? null,
  });
  assert.deepEqual(r.added, ["src/new.js"]);
  assert.deepEqual(r.localeKeys, { [JA]: ["a.b"] });
  assert.deepEqual(r.cssChanges, { "src/x.css": { heads: ["x"] } });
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
  console.error(`verify-e2e-select-css-i18n: ${failed}/${cases.length} 件が落ちた`);
  process.exit(1);
}
console.log(`verify-e2e-select-css-i18n: ${cases.length} 件 OK`);
