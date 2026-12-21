#!/usr/bin/env node
/**
 * トップの「レースを開いたら、この2つで確かめる」の手順の見出し（この2つの開き方）が、ボット向け HTML で ja のときだけ手順の一覧の直前に出て、
 * 人の画面と同じ文であることを見る（2026-12-16）。崩れると、日中の照合（verify-bot-html-parity）が赤になる（文が人の画面に無い）か、
 * 言語版に ja の文が混ざる。aiIntroHtml を呼ぶだけで、ネットワーク・DB に依らない。
 */
import { aiIntroHtml } from "../../api/_lib/botPageHtml.js";
import { HOME_STEPS_TITLE } from "../../src/pure/homeStepsTitle.js";

const model = (dataGuide) => ({
  title: "t",
  lead: "l",
  facts: {
    operator: { text: "o", link: { href: "/profile", text: "p" } },
    data: { text: "d", updated: null },
    results: { text: "r", links: [], note: "n" },
  },
  paragraphs: [],
  checkTitle: "c",
  tools: [],
  steps: ["一つ目", "二つ目"],
  venuesLink: { text: "v", href: "#today-venues" },
  note: "x",
  ageNotice: "y",
  dataGuide,
  faqTitle: "f",
  faqItems: [],
});

const failures = [];
const ja = aiIntroHtml(model({ title: "g", lead: "g", items: [] }));
const other = aiIntroHtml(model(null));
const title = "<p>この2つの開き方</p>";
if (HOME_STEPS_TITLE !== "この2つの開き方") {
  failures.push(`手順の見出しの定数が変わっている: ${HOME_STEPS_TITLE}`);
}

if (!ja.includes(title)) failures.push("ja のボット向けに手順の見出しが無い");
if (ja.indexOf(title) > ja.indexOf("<ol>") || ja.indexOf(title) < 0) {
  failures.push("手順の見出しが手順の一覧（ol）の直前に無い");
}
if (other.includes("この2つの開き方")) {
  failures.push("ja 以外のボット向けに ja の手順の見出しが混ざっている");
}

if (failures.length > 0) {
  console.error(failures.map((f) => `NG: ${f}`).join("\n"));
  process.exit(1);
}
console.log("OK: 手順の見出しは ja のボット向けだけ、手順の一覧の直前に出る");
