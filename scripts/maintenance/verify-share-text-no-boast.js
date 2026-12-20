#!/usr/bin/env node
/**
 * 共有ボタンの投稿文（panel.sharePrediction・panel.shareTurnHit.closing の選ばれうる全部）が、精度・的中率を誇る語や利用者の感想の形に戻らないことを守る。
 *
 * 文を選ぶ src/pure/shareVariants.js の allShareVariantTexts を呼び、4言語の訳で引いた全文を検査する。
 *
 *   node scripts/maintenance/verify-share-text-no-boast.js
 */
import assert from "node:assert/strict";
import {
  SHARE_PREDICTION_VARIANTS,
  SHARE_TURN_HIT_VARIANTS,
  allShareVariantTexts,
  pickVariant,
} from "../../src/pure/shareVariants.js";
import ja from "../../src/locales/ja/common.json" with { type: "json" };
import en from "../../src/locales/en/common.json" with { type: "json" };
import ko from "../../src/locales/ko/common.json" with { type: "json" };
import zhTW from "../../src/locales/zh-TW/common.json" with { type: "json" };

// 共有文だけに掛ける語（精度・的中率は画面の他の所では使ってよいので、共有文の選択肢にだけ掛ける）
const BANNED = {
  ja: /精度|的中率|信頼でき|驚い|また当たった|満足|嬉しい|すごい|当たりますように/,
  en: /accura|sharp|hit rate|reliable|impressed|hit again|amazing|happy|fingers crossed/i,
  ko: /정확|적중률|믿을|놀랐|또 AI 예상이 맞|만족|기뻐|대단/,
  "zh-TW": /精準|準確|命中率|可靠|驚訝|又命中|滿意|開心|太厲害/,
};
// 運営が書いた感想（驚き・喜び・称賛の一人称の言い方）は、共有文に限らず訳の全文に出さない（今は0件）
const FEELING = {
  ja: /信頼でき|驚い|また当たった|嬉しい|すごい|当たりますように/,
  en: /impressed|hit again|amazing|happy|fingers crossed/i,
  ko: /놀랐|기뻐|대단/,
  "zh-TW": /驚訝|又命中|開心|太厲害/,
};
const stringsOf = (node, path = "") =>
  typeof node === "string"
    ? [{ path, text: node }]
    : node && typeof node === "object"
      ? Object.entries(node).flatMap(([k, v]) => stringsOf(v, path ? `${path}.${k}` : k))
      : [];
const LOCALES = { ja, en, ko, "zh-TW": zhTW };

// 選ぶ番号が 1〜count に収まり、端も出る
assert.equal(pickVariant(5, () => 0), 1);
assert.equal(pickVariant(5, () => 0.999), 5);

for (const [lang, banned] of Object.entries(BANNED)) {
  const t = (key) => key.split(".").reduce((o, k) => o?.[k], LOCALES[lang]);
  const all = allShareVariantTexts(t);
  assert.equal(
    all.length,
    SHARE_PREDICTION_VARIANTS + SHARE_TURN_HIT_VARIANTS,
    `${lang}: 文面の数`,
  );
  for (const { key, text } of all) {
    assert.equal(typeof text, "string", `${lang} ${key} が無い`);
    assert.ok(!banned.test(text), `${lang} ${key} に誇大・感想の語: ${text}`);
  }
  for (const { path, text } of stringsOf(LOCALES[lang])) {
    assert.ok(!FEELING[lang].test(text), `${lang} ${path} に運営の感想の言い方: ${text}`);
  }
}
console.log("verify-share-text-no-boast: OK");
