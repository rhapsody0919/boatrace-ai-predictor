#!/usr/bin/env node
/**
 * 「AI用にコピー」の質問の例（帯の「この質問でコピー」）を付けたとき、書き出し（範囲）と末尾の断りは変わらず、型の依頼だけが例の質問に替わることを守る。
 *
 * src/utils/aiCopyPrompts.js と実際の locale（ja / en / ko / zh-TW）で確かめる（G1 の AI用にコピー 3/5）。DB 接続は不要。
 *   - question を渡すと、書き出し＋その質問＋末尾の断りになり、型の依頼の文は入らない
 *   - 書き出しは research（集計を入れたか）に従う: true は「龍神レーダーの集計」あり、false は出走表データだけ
 *   - {{}} やキーがそのまま出ない
 */
import { createRequire } from "node:module";
import { getAiCopyPromptText } from "../../src/utils/aiCopyPrompts.js";

const require = createRequire(import.meta.url);
const LANGS = ["ja", "en", "ko", "zh-TW"];
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};

const lookup = (dict, key) =>
  key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), dict);
const makeT = (dict) => (key, params = {}) => {
  const found = lookup(dict, key);
  if (typeof found !== "string") return key;
  return found.replace(/\{\{(\w+)\}\}/g, (_, n) =>
    params[n] === undefined ? `{{${n}}}` : String(params[n]),
  );
};

for (const lang of LANGS) {
  const dict = require(`../../src/locales/${lang}/common.json`);
  const t = makeT(dict);
  const question = "QUESTION-MARK";
  const disclaimer = t("aiCopy.promptDisclaimer");
  check(
    `${lang}: 集計ありと出走表データだけで書き出しが違う`,
    t("aiCopy.promptLead") !== t("aiCopy.promptLeadTable"),
  );
  for (const research of [true, false]) {
    const lead = t(research ? "aiCopy.promptLead" : "aiCopy.promptLeadTable");
    const text = getAiCopyPromptText(t, "axis", { research, question });
    const label = `${lang} research=${research}`;
    check(`${label}: 書き出しで始まる`, text.startsWith(lead), text);
    check(`${label}: 質問が入る`, text.includes(question), text);
    check(`${label}: 末尾が断り`, text.endsWith(disclaimer), text);
    check(
      `${label}: 型の依頼は入らない`,
      !text.includes(t("aiCopy.promptAxis", { lead }).slice(lead.length)),
      text,
    );
    check(`${label}: 未解決の {{}} やキーが出ない`, !/\{\{|aiCopy\./.test(text), text);
  }
}

if (failures.length > 0) {
  console.error(`NG: ${failures.length} 件\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("OK: 質問の例を付けても書き出しと末尾の断りは変わらず、型の依頼だけが替わる（4言語）");
