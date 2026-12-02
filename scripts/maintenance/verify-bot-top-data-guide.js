#!/usr/bin/env node
/**
 * ボット向けのトップ（/api/bot-page/top）に、人の画面と同じ「ボートレースのデータ分析で見られること」の節が ja だけ、確かめ方の後・よくある質問の前に出ることを見る（2026-12-02）。
 *
 * 崩れると、bingbot・AI クローラーにデータの深いページ（/winning-technique・/today・/races・/racers）への入口の本文とリンクが届かないか、
 * 言語版に ja 専用のページへのリンクが混ざる。
 * 製品の t（api/_lib/botPage.js の getLocaleT）・buildTopModel・renderTopHtml・HOME_DATA_GUIDE を呼ぶだけ。
 * ネットワークにも DB にも接続しない。レースはフィクスチャ（scripts/lib/__fixtures__/races-today）を使う。
 */
import { readFileSync } from "node:fs";
import { getLocaleT } from "../../api/_lib/botPage.js";
import { renderTopHtml } from "../../api/_lib/botPageRender.js";
import { escapeHtml } from "../../api/_lib/botPageHtml.js";
import { buildTopModel } from "../../src/utils/botPageModel.js";
import { HOME_DATA_GUIDE } from "../../src/pure/homeDataGuide.js";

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

async function bodyOf(lang) {
  const t = await getLocaleT(lang);
  const html = renderTopHtml(buildTopModel(fresh(), { t, lang, today: "2026-10-11", nowHHMM: "09:00" }));
  return { t, body: html.split("<body>")[1] ?? "" };
}

const HREFS = ["/winning-technique", "/today", "/races", "/racers"];

{
  const { t, body } = await bodyOf("ja");
  const at = (s) => body.indexOf(s);
  const title = at(`<p>${escapeHtml(HOME_DATA_GUIDE.title)}</p>`);
  check("ja: 節の題がある", title >= 0, "見つからない");
  check("ja: 導入がある", at(`<p>${escapeHtml(HOME_DATA_GUIDE.lead)}</p>`) > title, "題の後に無い");
  for (const item of HOME_DATA_GUIDE.items) {
    check(
      `ja: ${item.href} の行`,
      body.includes(`<li><a href="${item.href}">${escapeHtml(item.label)}</a><span>${escapeHtml(item.text)}</span></li>`),
      "行が無いか形が違う",
    );
  }
  const hrefs = HOME_DATA_GUIDE.items.map((i) => i.href);
  check("ja: 行き先は既存の4ページ", JSON.stringify(hrefs) === JSON.stringify(HREFS), hrefs.join(","));
  const checkTitle = at(`<h3>${escapeHtml(t("home.aiIntro.checkTitle"))}</h3>`);
  const faqTitle = at(`<h3>${escapeHtml(t("home.aiIntro.faqTitle"))}</h3>`);
  check(
    "ja: 確かめ方の後・よくある質問の前（人の画面と同じ置き場）",
    checkTitle >= 0 && checkTitle < title && title < faqTitle,
    `${checkTitle} / ${title} / ${faqTitle}`,
  );
  for (const word of ["予想", "的中", "回収", "%", "競艇"]) {
    check(
      `ja: 節に「${word}」が無い`,
      !JSON.stringify(HOME_DATA_GUIDE).includes(word),
      word,
    );
  }
}

for (const lang of ["en", "ko", "zh-TW"]) {
  const { body } = await bodyOf(lang);
  check(`${lang}: 節を出さない`, !body.includes(escapeHtml(HOME_DATA_GUIDE.title)), "言語版に ja の節がある");
}

if (failures.length > 0) {
  console.error(`✗ verify-bot-top-data-guide: ${failures.length}/${checked} 件が失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`✓ verify-bot-top-data-guide: ${checked} 件を確認`);
