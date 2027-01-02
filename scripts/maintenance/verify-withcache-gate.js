#!/usr/bin/env node
/**
 * withCache の呼び出しが減る向きだけの表で止まる（表の外・越え・別名・表の増えが赤、減りは警告）ことを守る（ADR-0126 決定3）
 *
 * 使い方: node scripts/maintenance/verify-withcache-gate.js
 */
import { countWithCacheRefs, judgeWithCache, runWithCacheGate } from "./withCacheGate.js";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

const one = 'import { withCache } from "./core.js";\nexport const get = () => withCache("k", load);\n';
const two = `${one}export const other = () => withCache("k2", load);\n`;
const judge = (source, cap, baseCap) =>
  judgeWithCache({
    files: { "src/services/x.js": source },
    table: { files: cap ? { "src/services/x.js": cap } : {} },
    baseTable: baseCap === undefined ? null : { files: baseCap ? { "src/services/x.js": baseCap } : {} },
  });

check("import と宣言と注釈と文字列は数えない", countWithCacheRefs(`${one}// withCache\nexport const label = "withCache";\n`).count === 1 &&
  countWithCacheRefs("export function withCache() {}\n").count === 0);
check("member と代入の参照は数える", countWithCacheRefs("const a = core.withCache;\nconst b = withCache;\n").count === 2);
check("表のとおりは緑", judge(one, 1, 1).errors.length === 0 && judge(one, 1, 1).warnings.length === 0);
check("表の外の呼び出しは赤", judge(one, 0, 0).errors.length === 1);
check("数の越えは赤", judge(two, 1, 1).errors.length === 1);
check("別名の import は赤", judge('import { withCache as keep } from "./core.js";\nkeep("k", load);\n', 0).errors.length === 1);
check("表に行を足すのは赤", judge(one, 1, 0).errors.length === 1);
check("表の数を上げるのは赤", judge(two, 2, 1).errors.length === 1);
check("減りは赤にせず警告", judge(one, 2, 2).errors.length === 0 && judge(one, 2, 2).warnings.length === 1);
check("parse できないファイルは赤", judge("withCache(", 1).errors.length === 1);
check("src の外は数えない", judgeWithCache({ files: { "scripts/x.js": one }, table: { files: {} } }).errors.length === 0);

// 今の木が表に収まる（表の増えは CI の lint-changed --ci が base と比べる）
const now = runWithCacheGate({ cwd: process.cwd(), base: "HEAD" });
check("今の HEAD は表に収まる", now.errors.length === 0, now.errors.join(" / "));

process.exit(failed ? 1 : 0);
