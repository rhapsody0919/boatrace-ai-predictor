#!/usr/bin/env node
/**
 * 網羅のビルドが spec ごとに使った訳のキーと CSS のファイルを記録し、本番の build には何も足さないことを守る（e2e-selected-scope 8章、段 A2）。
 *
 * 守るもの:
 *   - vite.config.js は E2E_SOURCEMAP=1 のときだけ記録の plugin を入れる（本番の build は今のまま）
 *   - 訳: i18n.js の最後に t を包む文が足され、包んだ t は元の戻り値を返し、使ったキー（配列も）を sessionStorage に重ねずに貯める。
 *     貯められない所でも画面を止めない
 *   - CSS: 各 CSS の頭に境の印が入り（?raw 等は除く）、印を圧縮の後に残す設定（legalComments: inline）が付く。リポジトリの外は「-」
 *   - 使った範囲 → 印の直後から次の印までのファイル。最初の印より前・外の CSS・印の文字だけの範囲は数えない
 *   - 表: 訳のキー・CSS を spec ごとの和で別に載せ、空の spec と一覧に無い spec は載せない。配列でない行は落とす
 * ブラウザ・vite build には触らない（束で印が残ることは設計の 8.2 と PR の検証で確かめた）。
 */
import {
  EXTERNAL_CSS,
  I18N_KEYS_STORAGE,
  cssBoundaryMarker,
  cssFilesOfCoverage,
  cssMarkerName,
  e2eCoverageBuildPlugins,
  i18nRecorderCode,
} from "../lib/e2eCoverageBuild.js";
import { buildCoverageMap, parseCoverageRows } from "../lib/e2eCoverageMap.js";

let failures = 0;
function check(label, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) console.log(`✅ ${label}`);
  else {
    failures += 1;
    console.error(`❌ ${label}\n   期待 ${e}\n   実際 ${a}`);
  }
}

// --- vite.config.js は印のときだけ入れる ---
const pluginNames = async (flag) => {
  if (flag) process.env.E2E_SOURCEMAP = "1";
  else delete process.env.E2E_SOURCEMAP;
  const mod = await import(`../../vite.config.js?flag=${flag}`);
  return mod.default.plugins
    .flat()
    .map((p) => p?.name)
    .filter((n) => n?.startsWith("e2e-coverage"));
};
check(
  "本番の build（印なし）には記録の plugin が無い",
  await pluginNames(false),
  [],
);
check("E2E_SOURCEMAP=1 のときだけ2つ入る", await pluginNames(true), [
  "e2e-coverage-i18n-keys",
  "e2e-coverage-css-boundary",
]);
delete process.env.E2E_SOURCEMAP;

// --- plugin ---
const [i18nPlugin, cssPlugin] = e2eCoverageBuildPlugins({
  i18nFile: "web/i18n.js",
});
i18nPlugin.configResolved({ root: "/proj" });
check(
  "i18n.js の最後に包む文を足す",
  i18nPlugin.transform("const i18n = 1;", "/proj/web/i18n.js").code,
  `const i18n = 1;${i18nRecorderCode()}`,
);
check(
  "ほかの JS は変えない",
  i18nPlugin.transform("x", "/proj/web/App.jsx"),
  undefined,
);
check("印を圧縮の後に残す設定", cssPlugin.config(), {
  esbuild: { legalComments: "inline" },
});
check(
  "CSS の頭に境の印",
  cssPlugin.transform("a{}", "/proj/web/a.css?used").code,
  "/*! src:web/a.css */\na{}",
);
check(
  "node_modules の CSS は「-」",
  cssMarkerName("/proj/node_modules/x/y.css", "/proj"),
  EXTERNAL_CSS,
);
check(
  "?raw の CSS（文字として読む）には入れない",
  cssPlugin.transform("a{}", "/proj/web/a.css?raw"),
  undefined,
);
check(
  "CSS でないものには入れない",
  cssPlugin.transform("a", "/proj/web/a.js"),
  undefined,
);

// --- 包んだ t ---
function runRecorder(initial, { failWrite = false } = {}) {
  const store = new Map(initial ? [[I18N_KEYS_STORAGE, initial]] : []);
  const sessionStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      if (failWrite) throw new Error("denied");
      store.set(k, v);
    },
  };
  const i18n = {
    calls: 0,
    t(key) {
      this.calls += 1;
      return `訳:${key}`;
    },
  };
  new Function("i18n", "sessionStorage", i18nRecorderCode())(
    i18n,
    sessionStorage,
  );
  return {
    i18n,
    read: () => JSON.parse(store.get(I18N_KEYS_STORAGE) ?? "null"),
  };
}
{
  const { i18n, read } = runRecorder('["old.key"]');
  check(
    "元の t の戻り値を返す",
    [i18n.t("race.title"), i18n.t(["a.b", "c.d"])],
    ["訳:race.title", "訳:a.b,c.d"],
  );
  i18n.t("race.title");
  check("使ったキーを前の分に重ねて、重ねずに貯める（配列も）", read(), [
    "old.key",
    "race.title",
    "a.b",
    "c.d",
  ]);
  const failing = runRecorder(null, { failWrite: true });
  check("貯められなくても t は動く", failing.i18n.t("x.y"), "訳:x.y");
}

// --- 範囲 → ファイル ---
const a = cssBoundaryMarker("web/a.css");
const ext = cssBoundaryMarker(EXTERNAL_CSS);
const b = cssBoundaryMarker("web/b.css");
const text = `x{}${a}.a{}${ext}.e{}${b}.b{}`;
const at = (s) => ({ start: text.indexOf(s), end: text.indexOf(s) + s.length });
check(
  "使った規則のある src の CSS だけ",
  [...cssFilesOfCoverage({ text, ranges: [at(".b{}")] })],
  ["web/b.css"],
);
check(
  "最初の印より前・外の CSS は数えない",
  [...cssFilesOfCoverage({ text, ranges: [at("x{}"), at(".e{}")] })],
  [],
);
check(
  "印の文字だけの範囲は数えない",
  [...cssFilesOfCoverage({ text, ranges: [at(a.trim())] })],
  [],
);
check(
  "複数のファイル",
  [...cssFilesOfCoverage({ text, ranges: [at(".a{}"), at(".b{}")] })].sort(),
  ["web/a.css", "web/b.css"],
);

// --- 表 ---
const rows = parseCoverageRows([
  [
    {
      spec: "b.spec.js",
      files: ["web/B.jsx"],
      i18nKeys: ["k.two"],
      cssFiles: ["web/b.css"],
    },
    {
      spec: "a.spec.js",
      files: ["web/A.jsx"],
      i18nKeys: ["k.one"],
      cssFiles: [],
    },
    { spec: "a.spec.js", files: ["web/A.jsx"], i18nKeys: ["k.zero", "k.one"] },
    { spec: "gone.spec.js", files: ["web/G.jsx"], i18nKeys: ["k.g"] },
  ]
    .map((r) => JSON.stringify(r))
    .join("\n"),
]);
const built = buildCoverageMap({
  rows,
  specs: ["a.spec.js", "b.spec.js"],
  specTexts: {},
  generatedAt: "t",
  sha: "s",
});
check("訳のキーは spec ごとの和（並べる）", built.i18nKeys, {
  "a.spec.js": ["k.one", "k.zero"],
  "b.spec.js": ["k.two"],
});
check("CSS は空の spec を載せない", built.cssFiles, {
  "b.spec.js": ["web/b.css"],
});
let thrown = null;
try {
  parseCoverageRows([
    JSON.stringify({ spec: "a", files: [], cssFiles: "web/a.css" }),
  ]);
} catch (error) {
  thrown = error.message.includes("i18nKeys・cssFiles は配列か無し");
}
check("配列でない cssFiles の行は落とす", thrown, true);

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\nすべて成功");
