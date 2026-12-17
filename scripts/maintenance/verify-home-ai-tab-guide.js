#!/usr/bin/env node
/**
 * トップの「レースの AI予想タブで見られること」が、ボット向け HTML の ja にだけ出て、題・見出し4つ・例のリンクを持ち、
 * 結果を保証する語・的中・回収・数の約束を含まないことを見る（2026-12-17。ネットワーク・DB に依らない。aiIntroHtml を呼ぶだけ）。
 */
import { aiIntroHtml } from "../../api/_lib/botPageHtml.js";
import { HOME_AI_TAB_GUIDE } from "../../src/pure/homeAiTabGuide.js";

const model = (aiTabGuide) => ({
  title: "t", lead: "l", aiTabGuide,
  facts: {
    operator: { text: "o", link: { href: "/profile", text: "p" } },
    data: { text: "d", updated: null },
    results: { text: "r", links: [], note: "n" },
  },
  paragraphs: ["mm", "tt"], checkTitle: "c", tools: [], steps: ["一"],
  venuesLink: { text: "v", href: "#today-venues" },
  note: "x", ageNotice: "y", dataGuide: null, faqTitle: "f", faqItems: [],
});

const fail = (msg) => { console.error(`NG: ${msg}`); process.exitCode = 1; };
const ja = aiIntroHtml(model(HOME_AI_TAB_GUIDE));
const other = aiIntroHtml(model(null));

for (const s of [HOME_AI_TAB_GUIDE.title, HOME_AI_TAB_GUIDE.lead, HOME_AI_TAB_GUIDE.example.text, HOME_AI_TAB_GUIDE.note,
  ...HOME_AI_TAB_GUIDE.items.flatMap((i) => [i.label, i.text])]) {
  if (!ja.includes(s)) fail(`ja のボット向けに文が無い: ${s}`);
}
if (!ja.includes(`href="${HOME_AI_TAB_GUIDE.example.href}"`)) fail("例のリンクが無い");
if (HOME_AI_TAB_GUIDE.items.length !== 4) fail("見出しは4つ");
if (ja.indexOf(HOME_AI_TAB_GUIDE.title) < ja.indexOf("<p>mm</p>")) fail("説明文・3行・データの紹介文（verify-bot-page-function が連続を固定）の後に置く");
if (other.includes(HOME_AI_TAB_GUIDE.title)) fail("ja 以外に出ている");
const { note, ...rest } = HOME_AI_TAB_GUIDE;
const body = JSON.stringify(rest);
for (const w of ["的中", "回収", "必ず", "当たる", "%", "競艇"]) {
  if (body.includes(w)) fail(`書かない語: ${w}`);
}
if (!process.exitCode) console.log("OK: AI予想タブの説明は ja のボット向けだけ、データの紹介文の後、禁止の語なし");
