// モーター2連率の行の「?」（termHints.motor）が、公式の値に落ちた艇の扱い（「公式」の印・最良の比べ合いから外す）を4言語で説明していることを守る（定義の統一 E-1 の後続）
import assert from "node:assert/strict";
import ja from "../../src/locales/ja/common.json" with { type: "json" };
import en from "../../src/locales/en/common.json" with { type: "json" };
import ko from "../../src/locales/ko/common.json" with { type: "json" };
import zhTW from "../../src/locales/zh-TW/common.json" with { type: "json" };

const LOCALES = {
  ja: { json: ja, mark: "「公式」", exclude: "最良" },
  en: { json: en, mark: "\"Official\"", exclude: "best" },
  ko: { json: ko, mark: "「공식」", exclude: "최고" },
  "zh-TW": { json: zhTW, mark: "「官方」", exclude: "最佳" },
};

for (const [lang, { json, mark, exclude }] of Object.entries(LOCALES)) {
  const hint = json.termHints.motor;
  assert.equal(typeof hint, "string", `${lang}: termHints.motor が文でない`);
  assert.ok(hint.includes(mark), `${lang}: 「?」に公式の印 ${mark} の説明が無い`);
  assert.ok(hint.includes(exclude), `${lang}: 「?」に最良の比べ合いから外す説明が無い`);
}
console.log("OK: モーター2連率の「?」に、公式に落ちた艇の扱いの説明がある（4言語）");
