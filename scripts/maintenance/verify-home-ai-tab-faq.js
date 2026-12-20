#!/usr/bin/env node
/**
 * トップの FAQ「AI予想タブには何が出ますか？」が ja だけに入り（ja 以外の FAQPage の JSON-LD に ja 専用機能の問答を出さない）、
 * 「当たりますか」「何のデータ」の次（4番目）に置かれ、答えに結果を保証しない旨があり、index.html の JSON-LD の description が AI予想に触れることを見る
 * （2026-12-17）。buildFaqItems・toFaqPageLd を呼ぶだけで、ネットワーク・DB に依らない。
 */
import { readFileSync } from "node:fs";
import { buildFaqItems, toFaqPageLd } from "../../src/utils/homeAiIntroFaq.js";

const fail = (msg) => { console.error(`NG: ${msg}`); process.exitCode = 1; };
const t = (key) => key;
const Q = "AI予想タブには何が出ますか？";

const ja = buildFaqItems(t, true);
const other = buildFaqItems(t, false);
if (ja.length !== 8) fail(`ja の FAQ は8問（実際 ${ja.length}）`);
if (other.length !== 7) fail(`ja 以外の FAQ は7問のまま（実際 ${other.length}）`);
if (ja[3]?.question !== Q) fail("4番目に「AI予想タブには何が出ますか？」を置く");
if (other.some((i) => i.question === Q)) fail("ja 以外に ja 専用の問いが出ている");
for (const w of ["着順の見込み", "外枠アラート", "イン崩れ注意度", "出現パターン", "結果を保証するものではありません"]) {
  if (!ja[3]?.answer.includes(w)) fail(`答えに「${w}」が無い`);
}
const ld = toFaqPageLd(ja).mainEntity;
if (ld[3]?.name !== Q || ld[3]?.acceptedAnswer.text !== ja[3].answer) fail("FAQPage の JSON-LD が画面の問いと答えと食い違う");

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf-8");
const descs = [...html.matchAll(/"description": "([^"]*)"/g)].map((m) => m[1]);
const aiDescs = descs.filter((d) => d.includes("AI予想"));
if (aiDescs.length !== 2) fail(`index.html の JSON-LD の description（WebSite・SoftwareApplication）が AI予想に触れる（実際 ${aiDescs.length}）`);
if (aiDescs.some((d) => /保証|的中|回収|必ず/.test(d))) fail("description に保証・的中・回収の語");
if (!process.exitCode) console.log("OK: AI予想タブの FAQ は ja だけ・4番目・断りつき、JSON-LD の description は AI予想に触れる");
