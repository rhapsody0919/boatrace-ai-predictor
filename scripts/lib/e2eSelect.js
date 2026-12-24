/**
 * e2eSelect.js - PR の差分から、流す E2E の spec を選ぶ（範囲 selected、docs/design/e2e-selected-scope/design.md 2章）。
 * 毎晩（後に配備の前）の全件で作る網羅の表（scripts/lib/e2eCoverageMap.js の { generatedAt, sha, specs, always }）を引く。
 * 訳の JSON は、表の i18nKeys（設計 8.1）で引く。差分の本文が渡されない・表に記録が無いときは full。
 * 判定できない物は全部 full に倒す（安全側）。読み込み・git・ネットワークには触らない純関数で、材料は呼ぶ側が渡す。
 */

/** 表の古さの上限（目安、根拠なし。設計 2.1） */
export const MAX_MAP_AGE_MS = 2 * 24 * 60 * 60 * 1000;

/** 選んだ数がこの割合を超えたら full（分ける手間に見合わない。設計 2.1） */
export const MAX_SELECTED_RATIO = 0.5;

/** 差分にあっても E2E に効かないので数えないパス */
const IGNORED = [/^scripts\/maintenance\/verify-[^/]+\.js$/];

/** docs は spec が文字で読む物（例 blog-chart.spec.js の ../docs/design/blog-charts/*.json）だけ、その spec を選ぶ。ほかは数えない */
const DOCS = /^docs\//;

/** 全体に効くので、触ったら full（設計 2.1） */
const FULL_SRC = [
  /\.css$/, // 普通の CSS は全体に効く（ADR-0100 の追記）
  /^src\/styles\//,
  /^src\/main\.jsx$/,
  /^src\/AppRouter\.jsx$/,
];

const SPEC = /^e2e\/(.+\.spec\.js)$/;
const SRC_CODE = /^src\/.+\.(js|jsx|mjs)$/;
const LOCALE = /^src\/locales\/[^/]+\/[^/]+\.json$/;

/**
 * spec の本文から、Node 側で直に読む src と docs を拾う（`../src/…` の import・`loadSrc("/src/…")`・`"../docs/…"` の文字）。
 * 拡張子の補いと閉包は呼ぶ側（relativeImportGraph.js の reach）で行う
 * @param {string} specText
 * @returns {string[]} 指定のまま（`../src/x.js`・`/src/x.js`）
 */
export function nodeSrcSpecifiers(specText) {
  const out = new Set();
  for (const m of specText.matchAll(/from\s+["']((?:\.\.\/)+src\/[^"']+)["']/g))
    out.add(m[1]);
  for (const m of specText.matchAll(/loadSrc\(\s*["'](\/src\/[^"']+)["']/g))
    out.add(m[1]);
  for (const m of specText.matchAll(/["']((?:\.\.\/)+docs\/[^"'$`]+)["']/g))
    out.add(m[1]);
  return [...out];
}

/** src のファイル → それを動かした spec（ブラウザ側の表と Node 側の import を合わせる） */
function invert(specs, nodeImports) {
  const bySrc = new Map();
  const add = (src, spec) => {
    if (!bySrc.has(src)) bySrc.set(src, new Set());
    bySrc.get(src).add(spec);
  };
  for (const [spec, srcs] of Object.entries(specs))
    for (const s of srcs) add(s, spec);
  for (const [spec, srcs] of Object.entries(nodeImports))
    for (const s of srcs) add(s, spec);
  return bySrc;
}

// ---- 訳の JSON（設計 8.1） ----

/** 複数形の接尾辞を外した形でも引く（t("x", { count }) は "x" で記録される） */
const PLURAL = /(_ordinal)?_(zero|one|two|few|many|other)$/;

/** 記録したキーと変えたキーが、同じか親子（returnObjects・途中の階層の差し替え） */
function relatedKey(recorded, key) {
  return [key, key.replace(PLURAL, "")].some(
    (k) =>
      recorded === k ||
      recorded.startsWith(`${k}.`) ||
      k.startsWith(`${recorded}.`),
  );
}

/** JSON の葉 → 値の文字。配列は1つの葉 */
function leaves(value, prefix = "", out = new Map()) {
  const nested = value && typeof value === "object" && !Array.isArray(value);
  if (nested && Object.keys(value).length > 0) {
    for (const [k, v] of Object.entries(value))
      leaves(v, prefix ? `${prefix}.${k}` : k, out);
  } else out.set(prefix, JSON.stringify(value));
  return out;
}

/** 変えた・消したキー（changed）と足したキー（added）。読めなければ null */
function keyDiff({ base, head }) {
  if (base === null || head === null) return null;
  try {
    const before = leaves(JSON.parse(base));
    const after = leaves(JSON.parse(head));
    return {
      changed: [...before.keys()].filter((k) => after.get(k) !== before.get(k)),
      added: [...after.keys()].filter((k) => !before.has(k)),
    };
  } catch {
    return null;
  }
}

/** 1つのキーを使った spec。足したキー・記録の無いキーは、同じ親のキーを使った spec で引く */
function specsForKey(key, isAdded, byKey) {
  const parent = key.split(".").slice(0, -1).join(".");
  const usersOf = (test) =>
    [...byKey].flatMap(([k, specs]) => (test(k) ? [...specs] : []));
  const direct = usersOf((k) => relatedKey(k, key));
  if (!parent || (!isAdded && direct.length > 0)) return direct;
  const siblings = usersOf((k) => k === parent || k.startsWith(`${parent}.`));
  return [...direct, ...siblings];
}

function specsForLocale(path, { byKey, diffs, importers, bySrc, unkeyed }) {
  if (!byKey) return { full: `表に訳のキーが無い（古い表）: ${path}` };
  if (importers[path]?.length)
    return { full: `訳を直に読む src がある: ${path}` };
  const diff = diffs[path] ? keyDiff(diffs[path]) : null;
  if (!diff)
    return { full: `訳の差分を読めない（足した・消した言語を含む）: ${path}` };
  const specs = new Set([...(bySrc.get(path) ?? []), ...unkeyed]);
  for (const [keys, isAdded] of [
    [diff.changed, false],
    [diff.added, true],
  ]) {
    for (const key of keys) {
      const users = specsForKey(key, isAdded, byKey);
      if (users.length === 0)
        return { full: `訳のキーと親を使った spec が無い: ${key}` };
      for (const s of users) specs.add(s);
    }
  }
  const count = diff.changed.length + diff.added.length;
  return { specs, note: `${path} → 訳のキー ${count} 個` };
}

const full = (reasons) => ({ scope: "full", specs: [], reasons });

/** 表の有無と古さ。使えなければ full の理由を返す */
function mapProblem(map, now) {
  if (!map?.specs || !map.sha || !map.generatedAt) return "表が無い・読めない";
  const age = now - Date.parse(map.generatedAt);
  if (!(age >= 0 && age <= MAX_MAP_AGE_MS))
    return `表が古い・時刻が読めない（${map.generatedAt}）`;
  return null;
}

/** src のコード: 動かした spec と、直に import するファイルの spec */
function specsForSrc(path, { bySrc, importers, sinceMap }) {
  const own = bySrc.get(path);
  if (!own) return { full: `表に無い src: ${path}` };
  const users = importers[path] ?? [];
  const fresh = users.find((u) => sinceMap.has(u));
  if (fresh) return { full: `表の後に ${fresh} が ${path} を読むようになった` };
  const specs = new Set(own);
  for (const u of users) bySrc.get(u)?.forEach((s) => specs.add(s));
  return { specs, note: `${path} → ${own.size} spec` };
}

/** パスの形 → 選び方。どれにも当たらなければ full */
const KINDS = [
  [LOCALE, specsForLocale],
  [SRC_CODE, specsForSrc],
];

/**
 * 差分の1ファイルから選ぶ spec。full に倒すときは { full: 理由 }
 * @returns {{ specs: Iterable<string>, note?: string } | { full: string } | null} null は数えないパス
 */
function specsForPath(path, ctx) {
  const { bySrc, specFiles } = ctx;
  if (IGNORED.some((r) => r.test(path))) return null;
  if (DOCS.test(path))
    return bySrc.has(path) ? { specs: bySrc.get(path) } : null;
  const spec = path.match(SPEC);
  // 消した spec は流す物が無い（今の一覧を渡されたときだけ分かる）
  if (spec)
    return specFiles && !specFiles.has(spec[1]) ? null : { specs: [spec[1]] };
  const kind = !FULL_SRC.some((r) => r.test(path))
    ? KINDS.find(([pattern]) => pattern.test(path))
    : null;
  if (kind) return kind[1](path, ctx);
  return { full: `規則に当たらない・全体に効くファイル: ${path}` };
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
 * @param {string[]} [input.specFiles] 今ある spec（e2e/ からの相対）。渡せば、消えた spec を選ばない
 * @param {Record<string, { base: string | null, head: string | null }>} [input.diffs] 訳の JSON の差分の本文（無いファイルは null）
 * @returns {{ scope: "selected" | "full", specs: string[], reasons: string[] }}
 */
export function selectE2eSpecs(input) {
  const problem = mapProblem(input.map, input.now);
  if (problem) return full([problem]);
  // 差分が空なのは材料が無いとき（取り違え・取得の失敗）。選ばずに全部流す
  if (!input.changed?.length) return full(["差分が空"]);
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
  const live = ctx.specFiles
    ? [...picked].filter((s) => ctx.specFiles.has(s))
    : [...picked];
  return { scope: "selected", specs: live.sort(), reasons };
}

/** 選びの始めの状態（既定の値を埋める） */
function startState({
  map,
  importers = {},
  nodeImports = {},
  changedSinceMap = [],
  mustRun = [],
  specFiles,
  diffs = {},
}) {
  const always = map.always ?? [];
  // 訳の表。空（記録できていない）は無いのと同じ。記録の欠けた spec は何に依るか分からないので常に足す
  const side = (table) =>
    table && Object.keys(table).length > 0
      ? {
          by: invert(table, {}),
          missing: Object.keys(map.specs).filter((s) => !table[s]),
        }
      : { by: null, missing: [] };
  const keys = side(map.i18nKeys);
  return {
    total: Object.keys(map.specs).length + always.length,
    ctx: {
      bySrc: invert(map.specs, nodeImports),
      importers,
      sinceMap: new Set(changedSinceMap),
      specFiles: specFiles ? new Set(specFiles) : null,
      diffs,
      byKey: keys.by,
      unkeyed: keys.missing,
    },
    picked: new Set([...always, ...mustRun]),
  };
}
