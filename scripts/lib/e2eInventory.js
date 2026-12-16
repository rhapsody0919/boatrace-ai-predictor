/**
 * e2e の棚卸し（消す候補を出す報告）の判定。純粋な関数だけ。読み取り専用で、試験は消さない。
 * 入力は { path, source } の一覧（spec のパスは e2e/ からの相対）。fs に触らない。
 *
 * 候補は「根拠が機械で取れる物」だけ。消すかどうかは人が決め、消す PR は guard_weakening を通す。
 *   no-expect        試験があるのに expect が1つも無い（何も確かめない）
 *   always-true      expect(true).toBe(true) のように常に通る期待だけで成り立つ
 *   unconditional-skip  条件なしの test.skip(true)/test.fixme/describe.skip（動いていない）
 *   duplicate-title  別の spec に同じ題名（describe の題＋test の題）がある（同じ画面の同じ期待の疑い。要目視）
 *   missing-ref      相対 import・src/ のパスが今のリポジトリに無い（消えた部品を見ている）
 */

const TEST_RE = /^\s*(?:test|it)(?:\.(?:fixme|skip|only))?\s*\(\s*(["'`])((?:\\.|(?!\1).)*)\1/gm;
const EXPECT_RE = /\bexpect(?:\.soft|\.poll)?\s*\(/g;
const ALWAYS_TRUE_RE = /\bexpect\s*\(\s*(?:true|1|"[^"]*"|'[^']*')\s*\)\s*\.\s*(?:toBe|toEqual|toBeTruthy)\s*\(\s*(?:true|1|"[^"]*"|'[^']*')?\s*\)/g;
// 行頭（インデント0）だけ。関数の中の test.skip(true, …) は「見つからなければ skip」の条件つきが多く、字面では見分けられない。
const UNCOND_SKIP_RE = /^test\.(?:skip|fixme)\s*\(\s*(?:true\b|["'`])|^test\.describe\.(?:skip|fixme)\b/gm;
const IMPORT_RE = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'`](\.{1,2}\/[^"'`]+)["'`]/g;

export function countTests(source) {
  return [...source.matchAll(TEST_RE)].length;
}

export function testTitles(source) {
  return [...source.matchAll(TEST_RE)].map((m) => m[2].trim());
}

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** 1つの spec の事実。 */
export function analyzeSpec({ path: p, source }) {
  const code = strip(source);
  const tests = countTests(code);
  const expects = (code.match(EXPECT_RE) || []).length;
  const alwaysTrue = (code.match(ALWAYS_TRUE_RE) || []).length;
  const skips = (code.match(UNCOND_SKIP_RE) || []).length;
  return { path: p, tests, expects, alwaysTrue, skips, lines: source.split("\n").length };
}

/** fileExists(相対 import を解決した e2e からのパス) -> boolean は呼び側が与える（純粋さのため）。 */
export function findMissingRefs({ path: p, source }, resolveExists) {
  const out = [];
  for (const m of strip(source).matchAll(IMPORT_RE)) {
    if (!resolveExists(p, m[1])) out.push(m[1]);
  }
  return out;
}

const factCandidates = (f) => {
  const out = [];
  if (f.tests > 0 && f.expects === 0)
    out.push({ kind: "no-expect", path: f.path, why: `試験 ${f.tests} 本で expect が0` });
  if (f.tests > 0 && f.alwaysTrue > 0 && f.expects === f.alwaysTrue)
    out.push({ kind: "always-true", path: f.path, why: "期待が全て常に真" });
  if (f.skips > 0)
    out.push({ kind: "unconditional-skip", path: f.path, why: `条件なしの skip/fixme が ${f.skips} 件` });
  return out;
};

const duplicateTitles = (specs) => {
  const byTitle = new Map();
  for (const s of specs) {
    for (const t of new Set(testTitles(strip(s.source)))) {
      if (t.length < 12 || t.includes("${")) continue; // 短い題は偶然の一致が多い（目安・根拠なし）。テンプレートの題は展開後が別なので除く
      (byTitle.get(t) ?? byTitle.set(t, []).get(t)).push(s.path);
    }
  }
  return [...byTitle]
    .filter(([, paths]) => paths.length > 1)
    .map(([t, paths]) => ({ kind: "duplicate-title", path: paths.join(" , "), why: `同じ題名「${t}」` }));
};

const missingRefs = (specs, resolveExists) =>
  specs.flatMap((s) => {
    const miss = findMissingRefs(s, resolveExists);
    return miss.length ? [{ kind: "missing-ref", path: s.path, why: `無い参照: ${miss.join(", ")}` }] : [];
  });

export function inventory(specs, { resolveExists = () => true } = {}) {
  const facts = specs.map(analyzeSpec);
  const candidates = [
    ...facts.flatMap(factCandidates),
    ...duplicateTitles(specs),
    ...missingRefs(specs, resolveExists),
  ];
  const sum = (key) => facts.reduce((a, f) => a + f[key], 0);
  return { totals: { specs: facts.length, tests: sum("tests"), lines: sum("lines") }, facts, candidates };
}

/** Playwright の JSON レポート（任意）から遅い上位を出す。duration は ms。 */
export function slowest(report, n = 20) {
  const bySpec = new Map();
  const walk = (suite, file) => {
    const f = suite.file || file;
    for (const s of suite.specs || []) {
      for (const t of s.tests || []) {
        const d = (t.results || []).reduce((a, r) => a + (r.duration || 0), 0);
        bySpec.set(f, (bySpec.get(f) || 0) + d);
      }
    }
    for (const c of suite.suites || []) walk(c, f);
  };
  for (const s of report.suites || []) walk(s, s.file);
  return [...bySpec].sort((a, b) => b[1] - a[1]).slice(0, n).map(([path, ms]) => ({ path, sec: Math.round(ms / 1000) }));
}

export function toMarkdown({ totals, candidates }, slow = []) {
  const kinds = {};
  for (const c of candidates) (kinds[c.kind] ??= []).push(c);
  const lines = [
    `# e2e の棚卸し（消す候補の報告。読むだけで試験は消さない）`,
    ``,
    `spec ${totals.specs} 本 / 試験 ${totals.tests} 本 / ${totals.lines} 行`,
    ``,
  ];
  for (const [k, list] of Object.entries(kinds)) {
    lines.push(`## ${k}（${list.length}）`, ...list.map((c) => `- ${c.path} — ${c.why}`), ``);
  }
  if (!candidates.length) lines.push(`候補なし`, ``);
  if (slow.length) lines.push(`## 遅い上位（worker 秒、レポート由来）`, ...slow.map((s) => `- ${s.path} — ${s.sec}s`), ``);
  lines.push(`消す PR は候補ごとに別にし、guard_weakening の変異検査を通す。これは目安であり、消す判断は人。`);
  return lines.join("\n");
}
