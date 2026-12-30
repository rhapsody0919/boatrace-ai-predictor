/**
 * verifyPrPick.js - run-verify-pr.js（手元の verify:pr）が飛ばす verify と、差分に関わるので回す verify を選ぶ。
 * 飛ばす候補は2つ: PGlite を使う verify（到達する import で判定。手の一覧にしない）と、PGlite 以外で CI が遅い物（verify-pr-skip.json）。
 * 候補でも次のどれかなら回す。判定できない物は回す側に倒す（差分が取れない・依存の版の変更）。
 *   1. 差分のファイルが到達するファイル（verify 自身・相対 import・new URL・本文のコードのファイル名の字。消した import 先を含む）
 *   2. 差分のコードでないファイルと verify の名（.sql は拡張子なしでも）が到達するコードの本文に出る
 *   3. 差分のファイルの上のディレクトリを、到達するコードが列挙する（readdir・glob 等）
 * CI の verify:ci は全件のまま。飛ばさない組の CI の秒の合計には上限を置く（run-verify-registry.js が CI で見る）。
 */
import path from "node:path";
import { spawnSync } from "node:child_process";
import { CODE, fsIo, relativeSpecs, resolveSpec, stripComments } from "../lib/relativeImportGraph.js";

/** 手元で必ず回す組の CI の秒の合計の上限（目安、根拠なし）。同じ組がランナーの速さで 190〜339秒に揺れる（2026-12-30、15 run）ので、その上に置く */
export const BUDGET_SEC = 400;

const PGLITE = /(?:\bfrom|\bimport\s*\(?|\brequire\s*\()\s*["']@electric-sql\/pglite["']/;
const ENUMERATES = /\breaddir(?:Sync)?\s*\(|\bopendir(?:Sync)?\s*\(|\bglob(?:Sync)?\s*\(|import\.meta\.glob|ls-files|ls-tree|\bcodeFiles\s*\(/;
const CODE_LITERAL = /["'`]([\w@./-]+\.(?:m?js|jsx|cjs))["'`]/g;
const SPECIFIER = /(\bfrom\s*|\bimport\s*\(?\s*)["'][^"'\n]*["']/g;
// 版が変わると PGlite や node の振る舞いが変わる。どの verify に効くかは辿れない
const DEPENDENCIES = new Set(["package-lock.json", ".nvmrc"]);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 追跡している物と未追跡のファイル。取れなければ例外（黙って狭い閉包にしない） */
function repoFiles(root) {
  const r = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ls-files に失敗した: ${r.stderr ?? r.error?.message}`);
  return r.stdout.split("\n").filter(Boolean);
}

/** 本文の字のコードのファイル名（子プロセス・jsdom の描画の行き先）。斜線の無い名は同じ名の全部（安全側） */
function literalTargets(file, text, { root, io, byName }) {
  return [...text.matchAll(CODE_LITERAL)].flatMap(([, spec]) => {
    const direct = [path.resolve(path.dirname(file), spec), path.resolve(root, spec)].filter((p) => io.isFile(p));
    if (direct.length > 0) return direct;
    // 根からでないパス（"pages/X.jsx" 等）は末尾が合う物の全部
    const tail = `${path.sep}${path.normalize(spec)}`;
    return (byName.get(path.basename(spec)) ?? []).filter((p) => !spec.includes("/") || p.endsWith(tail));
  });
}

/** ファイル1つの中身の要約（verify の間で使い回す） */
function nodeOf(file, ctx) {
  const known = ctx.nodes.get(file);
  if (known) return known;
  const text = CODE.test(file) ? stripComments(ctx.io.read(file)) : "";
  const next = [];
  const missing = [];
  for (const { spec, optional } of relativeSpecs(text)) {
    const to = resolveSpec(file, spec, ctx.io);
    if (to) next.push(to);
    else if (!optional) missing.push(path.resolve(path.dirname(file), spec));
  }
  // ほかの verify の名の字は辿らない（試験の例に名を置いただけの物を PGlite を使う側にしない。変えた物は名の一致で拾う）
  next.push(...literalTargets(file, text, ctx).filter((p) => !/^verify-[^/]*$/.test(path.basename(p))));
  const node = { next, missing, text: text.replace(SPECIFIER, "$1''"), pglite: PGLITE.test(text), enumerates: ENUMERATES.test(text) };
  ctx.nodes.set(file, node);
  return node;
}

/** verify 1本の閉包（到達するファイル・コードの本文・辿れない import の行き先） */
function closureOf(script, ctx) {
  const files = new Set([path.join(ctx.root, "scripts/maintenance", script)]);
  const nodes = [];
  for (const file of files) {
    const node = nodeOf(file, ctx);
    nodes.push(node);
    for (const to of node.next) files.add(to);
  }
  // 本文の連結は大きいので、差分と比べるときだけ作る
  return {
    files,
    pglite: nodes.some((n) => n.pglite),
    get missing() {
      return nodes.flatMap((n) => n.missing);
    },
    get text() {
      return nodes.map((n) => n.text).join("\n");
    },
    get scanText() {
      return nodes.filter((n) => n.enumerates).map((n) => n.text).join("\n");
    },
  };
}

/** 名前が本文に出るか（pit-report-job.js の中の job.js は数えない） */
const mentions = (text, name) => new RegExp(`(?<![\\w.-])${escapeRe(name)}(?![\\w-])`).test(text);

/**
 * 差分のファイルの上のディレクトリを、列挙して読むか（名前を知って読む物は名の一致で拾う）。
 * 根の直下（src・docs 等）はどこにでも出る語なので、列挙するファイルの本文だけを見る。深い段は親と続けて書かれたときだけ
 * （racer・blog 等はディレクトリでない字にも出る）。区切りや大文字を含む名（db-migration・verifyData）は名だけでも数える。
 * 続けて次の段を足す形（"src", "x"）は数えない
 */
function readsDirectoryOf(file, { text, scanText }) {
  if (!scanText) return undefined;
  const parts = file.split("/").slice(0, -1);
  return parts.find((name, i) => {
    const plain = i > 0 && !/[-_A-Z]/.test(name);
    const before = plain ? `${escapeRe(parts[i - 1])}["'\`]?\\s*[/,]\\s*["'\`]?` : `["'\`/]`;
    const slash = i > 0 ? "/?" : ""; // 根の直下の "src/" は前置きの照合で、列挙の行き先ではない
    return new RegExp(`${before}${escapeRe(name)}(?:/\\*|${slash}["'\`](?!\\s*,\\s*["'\`]))`).test(i > 0 ? text : scanText);
  });
}

/** 消した・移した先の無いファイルを import している（本文の中の見本の import は差分に当たらない限り数えない） */
const importsGone = (missing, file, root) => {
  const gone = path.resolve(root, file);
  return missing.some((m) => gone === m || gone.startsWith(`${m}.`) || gone.startsWith(`${m}${path.sep}index.`));
};

/** この差分で回す理由。関わらなければ null */
function reasonToRun(closure, changed, root) {
  const dependency = changed.find((f) => DEPENDENCIES.has(f));
  if (dependency) return `${dependency}（依存の版）`;
  const { files, missing, text, scanText } = closure;
  const reached = changed.find((f) => files.has(path.resolve(root, f)) || importsGone(missing, f, root));
  if (reached) return reached;
  for (const file of changed) {
    const base = path.basename(file);
    // コードは import と本文の字から閉包に入る。名の一致まで数えると同じ名の別のファイル（supabaseClient.js 等）で回りすぎる
    const names = base.endsWith(".sql") ? [base, base.slice(0, -4)] : CODE.test(base) && !base.startsWith("verify-") ? [] : [base];
    if (names.some((n) => mentions(text, n))) return `${base}（名が本文に出る）`;
    const dir = readsDirectoryOf(file, { text, scanText });
    if (dir) return `${file}（${dir} を読む）`;
  }
  return null;
}

function context({ root, io = fsIo, files }) {
  const byName = new Map();
  for (const f of files ?? repoFiles(root)) {
    if (!CODE.test(f)) continue;
    const name = path.basename(f);
    byName.set(name, [...(byName.get(name) ?? []), path.join(root, f)]);
  }
  return { root, io, byName, nodes: new Map() };
}

/**
 * @param {string[]} scripts tier=ci の verify の名（scripts/maintenance/ の下）
 * @param {string[]} listed verify-pr-skip.json の名
 * @param {string[] | null} changed 差分のファイル（根からの相対パス。取れないときは null＝全部回す）
 * @param {{ root: string, io?: import("../lib/relativeImportGraph.js").GraphIo, files?: string[] }} opts
 * @returns {{ run: string[], skipped: { script: string, kind: "PGlite"|"一覧" }[], touched: { script: string, why: string }[] }}
 */
export function pickForPr(scripts, listed, changed, opts) {
  const ctx = context(opts);
  const inList = new Set(listed);
  const picked = { run: [], skipped: [], touched: [] };
  for (const script of scripts) {
    const exists = ctx.io.isFile(path.join(ctx.root, "scripts/maintenance", script));
    const closure = exists ? closureOf(script, ctx) : null;
    const kind = closure?.pglite ? "PGlite" : inList.has(script) ? "一覧" : null;
    const why = !kind || !closure ? null : changed === null ? "差分が取れない" : reasonToRun(closure, changed, ctx.root);
    if (kind && !why) picked.skipped.push({ script, kind });
    else picked.run.push(script);
    if (why) picked.touched.push({ script, why });
  }
  return picked;
}

/** 除く一覧の verify のうち差分に関わる物 */
export function touchedSkipped(scripts, changed, opts) {
  if (changed.length === 0) return [];
  const existing = scripts.filter((s) => (opts.io ?? fsIo).isFile(path.join(opts.root, "scripts/maintenance", s)));
  return pickForPr(existing, existing, changed, { files: [], ...opts }).touched;
}

/**
 * 差分の無いときに手元で回る組の CI の秒の合計と上限
 * @param {{ script: string, ms: number }[]} timings CI で回した verify の所要
 * @param {string[]} handheld 手元で回る verify の名
 */
export function budgetOf(timings, handheld, limitSec = BUDGET_SEC) {
  const names = new Set(handheld);
  const mine = timings.filter((t) => names.has(t.script)).sort((a, b) => b.ms - a.ms);
  const sec = Math.round(mine.reduce((n, t) => n + t.ms, 0) / 1000);
  return { sec, count: mine.length, over: sec > limitSec, slowest: mine.slice(0, 5) };
}
