#!/usr/bin/env node
/**
 * ボット向けの会場ページ（/venue/N）の最下部に、人の画面と同じ「ボートレース{会場}の出走表・結果・データ」の節が ja だけ出ることを見る（2026-12-02）。
 *
 * 崩れると、bingbot・AI クローラーに会場名の語「ボートレース{会場}」の本文が届かないか、言語版に ja の文が混ざる。
 * 製品の t（api/_lib/botPage.js の getJaT・getLocaleT）・buildVenueModel・renderVenueHtml・venueLeadOf を呼ぶだけ。
 * ネットワークにも DB にも接続しない。レースはフィクスチャ（scripts/lib/__fixtures__/races-today）を使う。
 */
import { readFileSync } from "node:fs";
import { getJaT, getLocaleT } from "../../api/_lib/botPage.js";
import { renderVenueHtml } from "../../api/_lib/botPageRender.js";
import { escapeHtml } from "../../api/_lib/botPageHtml.js";
import { buildVenueModel } from "../../src/utils/botPageModel.js";
import { venueLeadOf } from "../../src/pure/venueLead.js";

const FIXTURE = new URL(
  "../lib/__fixtures__/races-today/races-today-2026-10-11.json",
  import.meta.url,
);
const fresh = () => JSON.parse(readFileSync(FIXTURE, "utf8"));

const failures = [];
let checked = 0;
function check(label, ok, detail) {
  checked += 1;
  if (!ok) failures.push(`${label}: ${detail}`);
}

const ja = await getJaT();
for (const venueCode of [1, 2, 12, 24]) {
  const venueName = ja(`venues.${venueCode}`);
  const lead = venueLeadOf(venueName);
  const html = renderVenueHtml(
    buildVenueModel(fresh(), venueCode, { t: ja, lang: "ja", today: "2026-10-11" }),
    ja("raceCard.view"),
  );
  const body = html.split("<body>")[1] ?? "";
  const section = `<section>\n<h2>${escapeHtml(lead.title)}</h2>\n<p>${escapeHtml(lead.text)}</p>\n</section>`;
  check(`ja ${venueName}: 節がある`, body.includes(section), "節が見つからない");
  check(
    `ja ${venueName}: 節は h1 とレースの一覧より後`,
    body.indexOf(section) > body.indexOf("<h1>") &&
      (!body.includes("</ol>") || body.indexOf(section) > body.indexOf("</ol>")),
    "置き場が人の画面（最下部）と違う",
  );
  check(
    `ja ${venueName}: 見出しに会場名の語`,
    lead.title === `ボートレース${venueName}の出走表・結果・データ`,
    lead.title,
  );
  for (const word of ["予想", "競艇", "数え"]) {
    check(`ja ${venueName}: 節に「${word}」が無い`, !(lead.title + lead.text).includes(word), lead.text);
  }
}

for (const lang of ["en", "ko", "zh-TW"]) {
  const tl = await getLocaleT(lang);
  const html = renderVenueHtml(
    buildVenueModel(fresh(), 1, { t: tl, lang, today: "2026-10-11" }),
    tl("raceCard.view"),
  );
  check(`${lang}: 節を出さない`, !html.includes("の出走表・結果・データ"), "言語版に ja の節がある");
}

if (failures.length > 0) {
  console.error(`✗ verify-bot-venue-lead: ${failures.length}/${checked} 件が失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`✓ verify-bot-venue-lead: ${checked} 件を確認`);
