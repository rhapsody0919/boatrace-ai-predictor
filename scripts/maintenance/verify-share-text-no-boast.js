#!/usr/bin/env node
/**
 * 共有ボタンの投稿文（panel.sharePrediction・panel.shareTurnHit.closing）が、精度・的中率を誇る語や利用者の感想の形に戻らないことを守る。
 *
 * share.js は Vite の拡張子なし import のため Node で読めない。そこで文を出す元の4言語の訳を
 * 実際に読み込み、share.js が選ぶ v1〜v5 の全部を検査する（文の数も share.js の定数と同じ5本）。
 *
 *   node scripts/maintenance/verify-share-text-no-boast.js
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const VARIANTS = 5;
const BANNED = {
  ja: /精度|的中率|信頼でき|驚い|また当たった|満足|嬉しい|すごい|当たりますように/,
  en: /accura|sharp|hit rate|reliable|impressed|hit again|amazing|happy|fingers crossed/i,
  ko: /정확|적중률|믿을|놀랐|또 AI 예상이 맞|만족|기뻐|대단/,
  "zh-TW": /精準|準確|命中率|可靠|驚訝|又命中|滿意|開心|太厲害/,
};

for (const [lang, banned] of Object.entries(BANNED)) {
  const panel = JSON.parse(
    readFileSync(new URL(`../../src/locales/${lang}/common.json`, import.meta.url), "utf8"),
  ).panel;
  const sets = {
    sharePrediction: panel.sharePrediction,
    "shareTurnHit.closing": panel.shareTurnHit.closing,
  };
  for (const [name, set] of Object.entries(sets)) {
    for (let i = 1; i <= VARIANTS; i++) {
      const text = set[`v${i}`];
      assert.ok(text, `${lang} ${name}.v${i} が無い（share.js は v1〜v${VARIANTS} から選ぶ）`);
      assert.ok(!banned.test(text), `${lang} ${name}.v${i} に誇大・感想の語: ${text}`);
    }
  }
}
console.log("verify-share-text-no-boast: OK");
