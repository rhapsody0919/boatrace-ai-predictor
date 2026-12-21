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

// 文の固定（本番の AI予想タブの中身と合わせた物。定数を書き換えると落ちる）
const LABELS = ["着順の出方", "5・6号艇の外枠アラート", "イン崩れ注意度", "1号艇が1着のときの出現パターン"];
if (JSON.stringify(HOME_AI_TAB_GUIDE.items.map((i) => i.label)) !== JSON.stringify(LABELS)) fail("見出し4つと並び（着順・外枠・注意度・出現パターン）");
const KEYS = ["3連単120通り", "3着以内", "全国勝率の差", "崩れやすい・中くらい・堅め", "過去90日", "出現回数と出現率"];
const itemsText = HOME_AI_TAB_GUIDE.items.map((i) => i.text).join("\n");
for (const k of KEYS) if (!itemsText.includes(k)) fail(`項目の文に「${k}」が無い`);
if (HOME_AI_TAB_GUIDE.example.href !== "/today#in-caution") fail("例のリンクは /today#in-caution");
if (!HOME_AI_TAB_GUIDE.note.includes("結果を保証するものではありません")) fail("断りに「結果を保証するものではありません」");
if (!HOME_AI_TAB_GUIDE.lead.includes("AI予想」のタブ")) fail("導入に開き方（「AI予想」のタブ）");
if (!Object.isFrozen(HOME_AI_TAB_GUIDE) || !Object.isFrozen(HOME_AI_TAB_GUIDE.items)) fail("定数は凍結");
const e = ja.match(/<a href="([^"]*)">/g) ?? [];
if (!e.some((a) => a === '<a href="/today#in-caution">')) fail("ボット向けに /today#in-caution のリンクが無い");
if ((ja.match(/<strong>/g) ?? []).length !== 4) fail("ボット向けの見出しは4つ");
const { note, ...rest } = HOME_AI_TAB_GUIDE;
const body = JSON.stringify(rest);
for (const w of ["的中", "回収", "必ず", "当たる", "%", "競艇"]) {
  if (body.includes(w)) fail(`書かない語: ${w}`);
}
if (!process.exitCode) console.log("OK: AI予想タブの説明は ja のボット向けだけ、データの紹介文の後、禁止の語なし");
