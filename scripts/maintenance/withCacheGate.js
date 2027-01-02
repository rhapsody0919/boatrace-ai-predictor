/**
 * withCacheGate.js - lint-changed --ci の関所: src の withCache の呼び出しを、減る向きだけの表で止める（ADR-0126 決定3）
 *
 * 新しい読みは控えを持たない本体を書き、控えは TanStack Query に任せる。表 withcache-exceptions.json はファイルごとの
 * 参照の数。赤にするもの: 表の外・数の越え・別名の import・表の増え・読めない。数が表より少なければ警告（表を下げる）
 */
import fs from "node:fs";
import path from "node:path";
import { parse } from "@babel/parser";
import { readJsonAt, readTreeSources } from "./lintTrees.js";

export const WITHCACHE_TABLE_PATH = "scripts/maintenance/withcache-exceptions.json";
const NAME = "withCache";

/** withCache の参照の数（import・export の指定と関数の宣言の名は数えない）と、別名を付けた指定の有無 */
export function countWithCacheRefs(source) {
  const out = { count: 0, renamed: false };
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node?.type !== "string") return;
    if (node.type === "ImportSpecifier" || node.type === "ExportSpecifier") {
      const [from, to] = node.type === "ImportSpecifier" ? [node.imported, node.local] : [node.local, node.exported];
      if (from.name === NAME && to.name !== NAME) out.renamed = true;
      return;
    }
    if (node.type === "Identifier" && node.name === NAME) out.count += 1;
    for (const [key, child] of Object.entries(node)) {
      if (key === "id" && node.type === "FunctionDeclaration") continue;
      if (child && typeof child === "object") walk(child);
    }
  };
  walk(parse(source, { sourceType: "module", plugins: ["jsx"] }).program);
  return out;
}

function tableGrowth(before, caps) {
  return Object.entries(caps).flatMap(([file, cap]) => {
    if (before[file] === undefined) return [`表に行を足した: ${file}`];
    return cap > before[file] ? [`表の数を上げた: ${file} ${before[file]} → ${cap}`] : [];
  });
}

// src の各ファイルの参照の数と、数える途中で見つけた赤
function countTree(files) {
  const counts = {};
  const errors = [];
  for (const [file, source] of Object.entries(files)) {
    if (!file.startsWith("src/") || !source.includes(NAME)) continue;
    try {
      const refs = countWithCacheRefs(source);
      counts[file] = refs.count;
      if (refs.renamed) errors.push(`${file}: withCache に別名を付けている（数えられなくなる）`);
    } catch (e) {
      errors.push(`${file} が parse できず数えられない: ${e.message}`);
    }
  }
  return { counts, errors };
}

/** HEAD の字 {path: source} と表を比べる。base の表があれば、行の足しと数の引き上げも赤 */
export function judgeWithCache({ files, table, baseTable = null }) {
  const caps = table?.files ?? {};
  const { counts, errors } = countTree(files);
  for (const [file, count] of Object.entries(counts)) {
    if (count > (caps[file] ?? 0))
      errors.push(`${file}: withCache の参照が ${count}（表は ${caps[file] ?? 0}）。控えを持たない本体を書き、控えは TanStack Query にする（ADR-0126）`);
  }
  const warnings = Object.entries(caps)
    .filter(([file, cap]) => (counts[file] ?? 0) < cap)
    .map(([file, cap]) => `${file}: withCache の参照が ${counts[file] ?? 0} に減った。表の ${cap} を下げる（0なら行を消す）`);
  if (baseTable) errors.push(...tableGrowth(baseTable.files ?? {}, caps));
  return { errors, warnings };
}

/** 戻り: { errors, warnings, log }。木や表が読めなければ errors に入れる（緑にしない） */
export function runWithCacheGate({ cwd, base }) {
  const out = { errors: [], warnings: [], log: [] };
  try {
    const table = JSON.parse(fs.readFileSync(path.join(cwd, WITHCACHE_TABLE_PATH), "utf8"));
    const baseTable = readJsonAt(cwd, base, WITHCACHE_TABLE_PATH);
    if (baseTable === null) out.log.push(`withcache-gate: base ${base} に表が無い（表を足す PR）。表の増えは見ない`);
    const r = judgeWithCache({ files: readTreeSources(cwd, "HEAD"), table, baseTable });
    out.errors.push(...r.errors.map((e) => `withCache ${e}`));
    out.warnings.push(...r.warnings.map((w) => `withCache ${w}`));
    out.log.push(`withcache-gate: 赤 ${out.errors.length} 件・警告 ${out.warnings.length} 件`);
  } catch (e) {
    out.errors.push(`withCache の関所が動かない（赤にする）: ${e.message}`);
  }
  return out;
}
