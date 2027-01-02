/**
 * e2eSelect.js - PR の差分から、流す E2E の spec を選ぶ（範囲 selected、docs/design/e2e-selected-scope/design.md 2章）。
 * 毎晩（後に配備の前）の全件で作る網羅の表（scripts/lib/e2eCoverageMap.js の { generatedAt, sha, specs, always }）を引く。
 * 判定できない物は全部 full に倒す（安全側）。読み込み・git・ネットワークには触らない純関数で、材料は呼ぶ側が渡す。
 * CSS・訳の JSON は、表の cssFiles・i18nKeys と差分の中身（呼ぶ側が渡す）が揃うときだけ選ぶ（段 A3、同 8章）。新しい src は読む側の spec。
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
  /^src\/styles\//,
  /^src\/main\.jsx$/,
  /^src\/AppRouter\.jsx$/,
];

const SPEC = /^e2e\/(.+\.spec\.js)$/;
const SRC_CODE = /^src\/.+\.(js|jsx|mjs)$/;
const CSS = /^src\/.+\.css$/;
const LOCALE = /^src\/locales\/[^/]+\/[^/]+\.json$/;
const PLURAL = /(_ordinal)?_(zero|one|two|few|many|other)$/;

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

/** CSS を「囲む @ 規則 → 前置き {中身}」の並びにする。括弧が合わなければ null */
function cssRules(text) {
  const out = [];
  const stack = [];
  let buf = "";
  for (const c of text.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (c === "{") {
      stack.push({ head: buf.trim().replace(/\s+/g, " "), nested: false });
      buf = "";
    } else if (c === "}") {
      const top = stack.pop();
      if (!top) return null;
      if (!top.nested) {
        const at = stack.map((s) => s.head);
        const body = buf.replace(/\s+/g, " ").trim();
        out.push({ at, head: top.head, body });
      }
      if (stack.length > 0) stack[stack.length - 1].nested = true;
      buf = "";
    } else if (c === ";" && stack.length === 0) {
      out.push({ at: [], head: buf.trim(), body: "" });
      buf = "";
    } else buf += c;
  }
  return stack.length === 0 ? out : null;
}

const classesIn = (selector) =>
  [...selector.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map((m) => m[1]);

/** CSS の中のセレクタに出るクラス（どのファイルが同じクラスを定義するかを引く） */
export function cssClasses(text) {
  return new Set((cssRules(text) ?? []).flatMap((r) => classesIn(r.head)));
}

/**
 * 変えた CSS の規則が、どのクラスに効くか。クラス・id で絞られない規則と、名前で他から参照する @ 規則は full
 * @returns {{ heads: string[] } | { full: string }} heads は変えた・足した・消したセレクタの頭のクラス
 */
export function cssChange(baseText, headText) {
  const [a, b] = [baseText, headText].map((t) => cssRules(t ?? ""));
  if (!a || !b) return { full: "CSS の括弧が合わない" };
  const key = (r) => JSON.stringify(r);
  const inA = new Set(a.map(key));
  const inB = new Set(b.map(key));
  const changed = [
    ...a.filter((r) => !inB.has(key(r))),
    ...b.filter((r) => !inA.has(key(r))),
  ];
  const heads = new Set();
  for (const { at, head } of changed) {
    if ([...at, head].some((h) => /^@(keyframes|-webkit-keyframes)/.test(h)))
      return { full: "@keyframes の変更" };
    if (head.startsWith("@")) return { full: `${head.split(" ")[0]} の変更` };
    for (const selector of head.split(",")) {
      const first = classesIn(selector)[0];
      if (first) heads.add(first);
      else if (!selector.includes("#"))
        return { full: `全体に効くセレクタ: ${selector.trim()}` };
    }
  }
  return { heads: [...heads] };
}

const leaves = (value, prefix, out) => {
  if (value !== null && typeof value === "object")
    for (const [k, v] of Object.entries(value))
      leaves(v, prefix ? `${prefix}.${k}` : k, out);
  else out.set(prefix, value);
  return out;
};

/** 訳の JSON の base と head で、足した・消した・変えたキー（複数形の接尾辞は外す） */
export function changedLocaleKeys(baseText, headText) {
  const [a, b] = [baseText, headText].map((t) =>
    leaves(JSON.parse(t ?? "{}"), "", new Map()),
  );
  const keys = [...new Set([...a.keys(), ...b.keys()])];
  return [
    ...new Set(
      keys
        .filter((k) => a.get(k) !== b.get(k))
        .map((k) => k.replace(PLURAL, "")),
    ),
  ];
}

/** 表の横の記録（spec → 値）を、値 → spec に。記録の無い spec は「何にも依らない」と読まず、必ず流す側に入れる */
function sideTable(map, field) {
  if (!map[field]) return null;
  const byValue = new Map();
  for (const [spec, values] of Object.entries(map[field]))
    for (const v of values) {
      if (!byValue.has(v)) byValue.set(v, []);
      byValue.get(v).push(spec);
    }
  const unrecorded = Object.keys(map.specs).filter((s) => !map[field][s]);
  return { byValue, unrecorded };
}

/** 変えた訳のキーを使った spec。使った spec が無ければ親のキー、それも無ければ full */
function specsForLocale(path, { i18n, localeKeys, bySrc }) {
  const changed = localeKeys[path];
  if (!i18n || !changed) return { full: `訳のキーを引けない: ${path}` };
  const specs = new Set([...i18n.unrecorded, ...(bySrc.get(path) ?? [])]);
  const used = [...i18n.byValue.keys()];
  for (const key of changed) {
    const parent = key.slice(0, key.lastIndexOf(".") + 1);
    let hit = used.filter(
      (u) => u === key || u.startsWith(`${key}.`) || key.startsWith(`${u}.`),
    );
    if (hit.length === 0 && parent)
      hit = used.filter((u) => u.startsWith(parent));
    if (hit.length === 0) return { full: `どの spec も使っていない訳: ${key}` };
    for (const u of hit) i18n.byValue.get(u).forEach((s) => specs.add(s));
  }
  return { specs, note: `${path} → ${changed.length} キー ${specs.size} spec` };
}

/** 表に無いファイルを読む側をたどって spec を集める。表にも新しいファイルにも当たらない読み手があれば null */
function specsViaImporters(path, ctx, seen = new Set()) {
  const specs = new Set(ctx.bySrc.get(path) ?? []);
  seen.add(path);
  for (const u of ctx.importers[path] ?? []) {
    if (seen.has(u)) continue;
    if (ctx.bySrc.has(u)) ctx.bySrc.get(u).forEach((s) => specs.add(s));
    else {
      const via = ctx.added.has(u) ? specsViaImporters(u, ctx, seen) : null;
      if (!via) return null;
      via.forEach((s) => specs.add(s));
    }
  }
  return specs.size > 0 ? specs : null;
}

/** 変えた CSS の規則を使った spec と、頭のクラスを定義する他の CSS を使った spec */
function specsForCss(path, ctx) {
  const change = ctx.cssChanges[path];
  if (!ctx.css || !change) return { full: `CSS を引けない: ${path}` };
  if (change.full) return { full: `${change.full}: ${path}` };
  const files = new Set([
    path,
    ...change.heads.flatMap((c) => ctx.cssOwners[c] ?? []),
  ]);
  const specs = new Set();
  for (const file of files) {
    let users = ctx.css.byValue.get(file);
    users ??= specsViaImporters(file, ctx);
    if (!users) return { full: `どの spec が使うか分からない CSS: ${file}` };
    users.forEach((s) => specs.add(s));
  }
  ctx.css.unrecorded.forEach((s) => specs.add(s));
  return { specs, note: `${path} → ${specs.size} spec` };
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

const full = (reasons) => ({ scope: "full", specs: [], reasons });

/** 表の有無と古さ。使えなければ full の理由を返す */
function mapProblem(map, now) {
  if (!map?.specs || !map.sha || !map.generatedAt) return "表が無い・読めない";
  const age = now - Date.parse(map.generatedAt);
  if (!(age >= 0 && age <= MAX_MAP_AGE_MS))
    return `表が古い・時刻が読めない（${map.generatedAt}）`;
  return null;
}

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
  return specsForSrc(path, ctx);
}

/** 表に無い src。この PR で足したファイルだけ、読む側の spec を使う */
function specsForUnmapped(path, ctx) {
  const via = ctx.added.has(path) ? specsViaImporters(path, ctx) : null;
  return via
    ? { specs: via, note: `新しい ${path} → ${via.size} spec` }
    : { full: `表に無い src: ${path}` };
}

/** src と、それ以外で規則に当たらないファイル */
function specsForSrc(path, ctx) {
  const global = FULL_SRC.some((r) => r.test(path));
  if (!global && CSS.test(path)) return specsForCss(path, ctx);
  if (!global && LOCALE.test(path)) return specsForLocale(path, ctx);
  if (!SRC_CODE.test(path) || global) {
    return { full: `規則に当たらない・全体に効くファイル: ${path}` };
  }
  const { bySrc, importers, sinceMap } = ctx;
  const own = bySrc.get(path);
  if (!own) return specsForUnmapped(path, ctx);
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
 * @param {string[]} [input.specFiles] 今ある spec（e2e/ からの相対）。渡せば、消えた spec を選ばない
 * @param {string[]} [input.added] この PR で足したファイル
 * @param {Record<string, string[]>} [input.localeKeys] 訳の JSON → 変えたキー（changedLocaleKeys）
 * @param {Record<string, { heads?: string[], full?: string }>} [input.cssChanges] CSS → cssChange の結果
 * @param {Record<string, string[]>} [input.cssOwners] クラス → それをセレクタに持つ CSS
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
  added = [],
  localeKeys = {},
  cssChanges = {},
  cssOwners = {},
}) {
  const always = map.always ?? [];
  return {
    total: Object.keys(map.specs).length + always.length,
    ctx: {
      bySrc: invert(map.specs, nodeImports),
      importers,
      sinceMap: new Set(changedSinceMap),
      specFiles: specFiles ? new Set(specFiles) : null,
      added: new Set(added),
      i18n: sideTable(map, "i18nKeys"),
      css: sideTable(map, "cssFiles"),
      localeKeys,
      cssChanges,
      cssOwners,
    },
    picked: new Set([...always, ...mustRun]),
  };
}
