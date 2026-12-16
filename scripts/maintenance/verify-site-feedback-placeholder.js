#!/usr/bin/env node
/**
 * ご意見ボックスの入力欄の例文が、「AI への質問ではなくサイトへのご意見」と伝えること（4言語）の検査。DB 接続は不要。
 * 出走表の「AI 用にコピー」の文がご意見に貼られた件（2026-12-15）で、AI のチャット欄と取り違えられないようにする
 */
import { readFileSync } from "node:fs";

const LANGS = { ja: /AI\s*への質問ではなく/, en: /not a question for AI/, ko: /AI에게 하는 질문이 아니라/, "zh-TW": /而非向 AI 提問/ };
let failed = 0;
for (const [lang, re] of Object.entries(LANGS)) {
  const json = JSON.parse(readFileSync(new URL(`../../src/locales/${lang}/common.json`, import.meta.url), "utf8"));
  const text = json.siteFeedback?.placeholder ?? "";
  const ok = re.test(text);
  console.log(`${ok ? "OK  " : "FAIL"} ${lang}: ${text}`);
  if (!ok) failed += 1;
}
process.exit(failed ? 1 : 0);
