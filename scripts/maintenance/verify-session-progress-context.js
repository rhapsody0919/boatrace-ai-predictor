#!/usr/bin/env node
/**
 * 進捗の一枚が長くても、SessionStart で渡す中身にゴールと次にやることが入ることを守る（8000 バイトの外に「次にやること」が出る一枚が24本あった）。
 */
import {
  MAX_CONTEXT_BYTES,
  startContext,
  stopDecision,
} from "./session-progress-file.js";

const failures = [];
let checked = 0;
function check(label, ok) {
  checked += 1;
  if (!ok) failures.push(label);
}

const filler = "- 2026-12-01 判断の記録の1行。あいうえお\n".repeat(1500); // 約 60KB
const make = (h) =>
  `branch: claude/x\n${h}ゴール\n次の AI 予想モデルを作る\n\n${h}枝と PR（#番号）\n- claude/x #1\n\n${h}判断の記録（日付つき）\n${filler}\n${h}次にやること\n- 台本を push する\n`;

for (const h of ["# ", "## "]) {
  const ctx = startContext({ file: "/p/f.md", content: make(h) });
  const tag = `見出し ${JSON.stringify(h)}`;
  check(`${tag}: 次にやることが渡る`, ctx.includes("台本を push する"));
  check(`${tag}: ゴールが渡る`, ctx.includes("次の AI 予想モデルを作る"));
  check(`${tag}: 枝と PR が渡る`, ctx.includes("claude/x #1"));
  check(`${tag}: 1行目の枝が残る`, ctx.includes("branch: claude/x"));
  check(`${tag}: 判断は残りで入る`, ctx.includes("判断の記録の1行"));
  check(
    `${tag}: 上限（本文）を超えない`,
    Buffer.byteLength(ctx.split("\n\n").slice(1).join("\n\n")) <=
      MAX_CONTEXT_BYTES,
  );
  check(
    `${tag}: 順は ゴール → 次にやること → 枝と PR → 判断`,
    ctx.indexOf("ゴール") < ctx.indexOf("次にやること") &&
      ctx.indexOf("次にやること") < ctx.indexOf("枝と PR") &&
      ctx.indexOf("枝と PR") < ctx.indexOf("判断の記録"),
  );
}
const small = "branch: claude/x\n# ゴール\nA\n# 次にやること\nB\n";
check(
  "短い一枚は全部渡る",
  startContext({ file: "/p/f.md", content: small }).includes("A") &&
    startContext({ file: "/p/f.md", content: small }).includes("B"),
);
check(
  "見出しが無い一枚は頭から渡す",
  startContext({ file: "/p/f.md", content: "メモ".repeat(5000) }).includes(
    "メモメモ",
  ),
);
const stop = stopDecision({
  stopHookActive: false,
  lastEditAt: 1e12,
  progressMtime: null,
  content: null,
  file: "/p/f.md",
});
check("Stop の知らせに判断の記録を移す1行", stop.reason.includes("private の別ファイル"));

if (failures.length > 0) {
  console.error("NG: 進捗の一枚の渡し方が期待どおりでない");
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`OK: 進捗の一枚の渡し方${checked}件を検証`);
