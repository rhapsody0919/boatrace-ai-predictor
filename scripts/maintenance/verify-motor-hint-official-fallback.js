// モーター2連率の行の「?」（termHints.motor）が、公式の値に落ちた艇の扱い（「公式」の印・最良の比べ合いから外す）を4言語で説明していることを守る（定義の統一 E-1 の後続）
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const MARK = { ja: "「公式」", en: "\"Official\"", ko: "「공식」", "zh-TW": "「官方」" };
const EXCLUDE = { ja: "最良", en: "best", ko: "최고", "zh-TW": "最佳" };

for (const lang of Object.keys(MARK)) {
  const json = JSON.parse(readFileSync(new URL(`../../src/locales/${lang}/common.json`, import.meta.url), "utf8"));
  const hint = json.termHints.motor;
  assert.equal(typeof hint, "string", `${lang}: termHints.motor が文でない`);
  assert.ok(hint.includes(MARK[lang]), `${lang}: 「?」に公式の印 ${MARK[lang]} の説明が無い`);
  assert.ok(hint.includes(EXCLUDE[lang]), `${lang}: 「?」に最良の比べ合いから外す説明が無い`);
}
console.log("OK: モーター2連率の「?」に、公式に落ちた艇の扱いの説明がある（4言語）");
