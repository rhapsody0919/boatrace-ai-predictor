#!/usr/bin/env node
/**
 * ボット向けの会場ページ（/venue/N）の最下部の「ボートレース{会場}の出走表・結果・データ」の節の HTML が、人の画面と同じ文で、ja 以外では空になることを見る（2026-12-02）。
 *
 * 崩れると、bingbot・AI クローラーに会場名の語「ボートレース{会場}」の本文が届かないか、言語版に ja の文が混ざるか、
 * ボット向けの本文に「着順」「払戻」等の結果の字が入る（verify-bot-page-function の決まり）。
 * 節の HTML の関数と文の関数を呼ぶだけ。ネットワーク・DB・ファイルの読み出しに依らない。
 * 節を会場ページのどこに差すか（レースの一覧の後）は botPageRender.js の renderVenueHtml の並びで、本番の照合が見る。
 */
import { venueLeadHtml } from "../../api/_lib/botVenueLeadHtml.js";
import { venueLeadOf } from "../../src/pure/venueLead.js";

// 結果は { label, ok, detail } の並びに貯め、最後に落ちた物だけを出す
const results = [];
const expectThat = (label, ok, detail) => results.push({ label, ok, detail });

// 呼び手（botPageHtml.js の escapeHtml）と同じ5文字の置き換えを表で
const ENTITY = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ENTITY[c]);

for (const venueName of ["桐生", "戸田", "住之江", "大村"]) {
  const lead = venueLeadOf(venueName);
  expectThat(`${venueName}: 見出し`, lead.title === `ボートレース${venueName}の出走表・結果・データ`, lead.title);
  expectThat(
    `${venueName}: 本文の頭`,
    lead.text.startsWith(`ボートレース${venueName}の開催日には、その日の出走表と締切時刻、`),
    lead.text,
  );
  expectThat(`${venueName}: 本文に直近1年のコース別の1着率と決まり手`, lead.text.includes("直近1年のコース別の1着率と決まり手"), lead.text);
  for (const word of ["予想", "競艇", "数え", "着順", "払戻", "オッズ"]) {
    expectThat(`${venueName}: 「${word}」が無い`, !(lead.title + lead.text).includes(word), lead.text);
  }
  expectThat(
    `${venueName}: 節の HTML`,
    venueLeadHtml(lead, esc) === `<section>\n<h2>${lead.title}</h2>\n<p>${lead.text}</p>\n</section>`,
    venueLeadHtml(lead, esc),
  );
}

// エスケープは呼び手の関数を全ての文に通す
expectThat(
  "全ての文をエスケープする",
  venueLeadHtml({ title: "a<b", text: "c&d" }, esc) === "<section>\n<h2>a&lt;b</h2>\n<p>c&amp;d</p>\n</section>",
  venueLeadHtml({ title: "a<b", text: "c&d" }, esc),
);

// ja 以外（モデルの lead が null）は何も出さない
expectThat("ja 以外は空", venueLeadHtml(null, esc) === "", "空でない");

const failed = results.filter((r) => !r.ok);
if (failed.length > 0) {
  console.error(`✗ verify-bot-venue-lead: ${failed.length}/${results.length} 件が失敗`);
  for (const r of failed) console.error(`  - ${r.label}: ${r.detail}`);
  process.exit(1);
}
console.log(`✓ verify-bot-venue-lead: ${results.length} 件を確認`);
