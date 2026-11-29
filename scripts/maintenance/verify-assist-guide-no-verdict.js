/**
 * 思考アシストのガイドの段①（堅い？荒れる？）の1文に「高め・低め・はっきりしない」の判定語を出さないこと（plan.md §14、G1 束5）
 *
 * 堅い？荒れる？の札の ↑↓ は #3731 で外したが、ガイドの段①だけが同じ判定（rough の verdict）から
 * 「1号艇の1着は高め・万舟は低め」を出し続けていた。判定がどの組でも、段①の文が判定語を含まないことを見る。
 *
 * 実行: node scripts/maintenance/verify-assist-guide-no-verdict.js
 */
import { guideSteps } from "../../src/utils/assistTheory.js";

const VERDICTS = ["high", "low", "unclear", null];
const failures = [];
for (const b1 of VERDICTS) {
  for (const m of VERDICTS) {
    const rough =
      b1 === null && m === null
        ? null
        : { b1: { verdict: b1 }, manshu: { verdict: m } };
    const steps = guideSteps({ post: false, rough, hintTop: null });
    const sub = steps[0]?.sub ?? "";
    if (/高め|低め|はっきりしない|↑|↓/.test(sub)) {
      failures.push(`b1=${b1} manshu=${m}: 「${sub}」`);
    }
    if (sub.length === 0 || sub.length > 40) {
      failures.push(`b1=${b1} manshu=${m}: 段①の文が空か40字を超える「${sub}」`);
    }
  }
}

if (failures.length > 0) {
  console.error("verify-assist-guide-no-verdict: 失敗");
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("verify-assist-guide-no-verdict: OK（判定の組 16 通り）");
