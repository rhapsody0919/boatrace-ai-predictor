#!/usr/bin/env node
/**
 * 集計期間の札（.period-tag、plan.md §14 案B、オーナー 2026-11-30）の見た目が、デザイントークンだけで書かれていること
 * （生の色・px の文字の大きさを使わない。ダークで消えないよう文字色は意味トークン）
 */
import fs from "node:fs";

const css = fs.readFileSync("src/components/race/TermHintButton.css", "utf8");
const block = /\.period-tag\s*\{([^}]*)\}/.exec(css)?.[1];
const errors = [];
// 同じ札を別の所で上書きしない（見た目の決まりが2か所に割れる）
const uses = css.split("period-tag").length - 1;
if (uses !== 1) errors.push(`.period-tag は TermHintButton.css に1回だけ書く（今 ${uses} 回）`);
if (!block) errors.push(".period-tag が TermHintButton.css に無い");
else {
  if (!/color:\s*var\(--text-secondary\)/.test(block)) errors.push("文字色は意味トークン --text-secondary");
  if (!/font-size:\s*var\(--font-size-sm\)/.test(block)) errors.push("文字の大きさは --font-size-sm");
  if (/#[0-9a-fA-F]{3,8}\b|\brgb\(/.test(block)) errors.push("生の色を使わない");
}
if (errors.length > 0) {
  console.error(`verify-period-tag-css: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-period-tag-css: OK");
