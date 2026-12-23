/**
 * e2eSelect.js - PR の差分から、流す E2E の spec を選ぶ（範囲 selected、docs/design/e2e-selected-scope/design.md 2章）。
 * 毎晩（後に配備の前）の全件で作る網羅の表（scripts/lib/e2eCoverageMap.js の { generatedAt, sha, specs, always }）を引く。
 * 判定できない物は全部 full に倒す（安全側）。読み込み・git・ネットワークには触らない純関数で、材料は呼ぶ側が渡す。
 */

/** 表の古さの上限（目安、根拠なし。設計 2.1） */
export const MAX_MAP_AGE_MS = 2 * 24 * 60 * 60 * 1000;

/** 選んだ数がこの割合を超えたら full（分ける手間に見合わない。設計 2.1） */
export const MAX_SELECTED_RATIO = 0.5;

/** 差分にあっても E2E に効かないので数えないパス */
const IGNORED = [/^docs\//, /^scripts\/maintenance\/verify-[^/]+\.js$/];

/** 全体に効くので、触ったら full（設計 2.1） */
const FULL_SRC = [
  /\.css$/, // 普通の CSS は全体に効く（ADR-0100 の追記）
  /^src\/locales\//, // 訳のキーは組み立てが多く、キーから画面を引けない
  /^src\/styles\//,
  /^src\/main\.jsx$/,
  /^src\/AppRouter\.jsx$/,
];

const SPEC = /^e2e\/(.+\.spec\.js)$/;
const SRC_CODE = /^src\/.+\.(js|jsx|mjs)$/;

/**
 * spec の本文から、Node 側で直に読む src を拾う（`../src/…` の import と `loadSrc("/src/…")`）。
 * 拡張子の補いと閉包は呼ぶ側（relativeImportGraph.js の reach）で行う
 * @param {string} specText
 * @returns {string[]} 指定のまま（`../src/x.js`・`/src/x.js`）
 */
export function nodeSrcSpecifiers(specText) {
  const out = new Set();
  for (const m of specText.matchAll(/from\s+["']((?:\.\.\/)+src\/[^"']+)["']/g)) out.add(m[1]);
  for (const m of specText.matchAll(/loadSrc\(\s*["'](\/src\/[^"']+)["']/g)) out.add(m[1]);
  return [...out];
}

/** src のファイル → それを動かした spec（ブラウザ側の表と Node 側の import を合わせる） */
function invert(specs, nodeImports) {
  const bySrc = new Map();
  const add = (src, spec) => {
    if (!bySrc.has(src)) bySrc.set(src, new Set());
    bySrc.get(src).add(spec);
  };
  for (const [spec, srcs] of Object.entries(specs)) for (const s of srcs) add(s, spec);
  for (const [spec, srcs] of Object.entries(nodeImports)) for (const s of srcs) add(s, spec);
  return bySrc;
}

const full = (reasons) => ({ scope: "full", specs: [], reasons });

/** 表の有無と古さ。使えなければ full の理由を返す */
function mapProblem(map, now) {
  if (!map?.specs || !map.sha || !map.generatedAt) return "表が無い・読めない";
  const age = now - Date.parse(map.generatedAt);
  if (!(age >= 0 && age <= MAX_MAP_AGE_MS)) return `表が古い・時刻が読めない（${map.generatedAt}）`;
  return null;
}

/**
 * 差分の1ファイルから選ぶ spec。full に倒すときは { full: 理由 }
 * @returns {{ specs: Iterable<string>, note?: string } | { full: string } | null} null は数えないパス
 */
function specsForPath(path, { bySrc, importers, sinceMap }) {
  if (IGNORED.some((r) => r.test(path))) return null;
  const spec = path.match(SPEC);
  if (spec) return { specs: [spec[1]] };
  if (!SRC_CODE.test(path) || FULL_SRC.some((r) => r.test(path))) {
    return { full: `規則に当たらない・全体に効くファイル: ${path}` };
  }
  const own = bySrc.get(path);
  if (!own) return { full: `表に無い src: ${path}` };
  const users = importers[path] ?? [];
  const fresh = users.find((u) => sinceMap.has(u));
  if (fresh) return { full: `表の後に ${fresh} が ${path} を読むようになった` };
  const specs = new Set(own);
  for (const u of users) bySrc.get(u)?.forEach((s) => specs.add(s));
  return { specs, note: `${path} → ${own.size} spec` };
}

/**
 * @param {object} input
 * @param {string[]} input.changed PR の差分のパス（リポジトリからの相対。改名は元と先の両方）
 * @param {{ generatedAt?: string, sha?: string, specs?: Record<string, string[]>, always?: string[] } | null} input.map 網羅の表
 * @param {number} input.now 今の時刻（ms）
 * @param {Record<string, string[]>} [input.importers] src のファイル → それを直に import するファイル（定数だけ読む画面の漏れを塞ぐ）
 * @param {Record<string, string[]>} [input.nodeImports] spec → Node 側で読む src の閉包
 * @param {string[]} [input.changedSinceMap] 表の sha から base までに変わったファイル（同じ日の新しい依存）
 * @param {string[]} [input.mustRun] 常に流す入口の spec
 * @returns {{ scope: "selected" | "full", specs: string[], reasons: string[] }}
 */
export function selectE2eSpecs(input) {
  const problem = mapProblem(input.map, input.now);
  if (problem) return full([problem]);
  const { total, ctx, picked } = startState(input);
  const reasons = [];
  for (const path of input.changed) {
    const hit = specsForPath(path, ctx);
    if (!hit) continue;
    if ("full" in hit) return full([hit.full]);
    for (const s of hit.specs) picked.add(s);
    if (hit.note) reasons.push(hit.note);
  }
  if (picked.size > total * MAX_SELECTED_RATIO) {
    return full([`選んだ spec が半分を超えた（${picked.size}/${total}）`]);
  }
  return { scope: "selected", specs: [...picked].sort(), reasons };
}

/** 選びの始めの状態（既定の値を埋める） */
function startState({ map, importers = {}, nodeImports = {}, changedSinceMap = [], mustRun = [] }) {
  const always = map.always ?? [];
  return {
    total: Object.keys(map.specs).length + always.length,
    ctx: { bySrc: invert(map.specs, nodeImports), importers, sinceMap: new Set(changedSinceMap) },
    picked: new Set([...always, ...mustRun]),
  };
}
