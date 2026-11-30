#!/usr/bin/env node
/**
 * 「?」の吹き出しの段（TermHintPopoverBody）の検査。意味 → 区切り線 → 集計期間 → 説明・読み方 → 確かめた事 の順で、無い段は出さず、線は1本だけ（plan.md §14、オーナー 2026-11-30）
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 部品を ESM に束ね、data: の URL から読み込む（react は node_modules から）
const component = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../src/components/race/TermHintPopoverBody.jsx");
const { outputFiles } = await build({
  stdin: { contents: `export { default } from ${JSON.stringify(component)};`, resolveDir: path.dirname(component), loader: "js" },
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
});
const { default: Body } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
const draw = (props) => renderToStaticMarkup(createElement("div", null, createElement(Body, props)));
const labels = { periodLabel: "集計期間", readingLabel: "読み方", verifiedLabel: "確かめた事" };
const meaning = { title: "平均STとは", text: "意味の文" };
const count = (html, s) => html.split(s).length - 1;
const order = (html, words) => words.every((w, i) => i === 0 || html.indexOf(words[i - 1]) < html.indexOf(w));

const errors = [];
const all = draw({ ...labels, meaning, period: "期間", explanation: { reading: "読む文", verified: "確かめた文" } });
if (!order(all, ["平均STとは", "意味の文", "集計期間", "読み方", "読む文", "確かめた事", "確かめた文"])) errors.push(`段の順（実際: ${all}）`);
if (count(all, "term-hint__stage--ruled") !== 1) errors.push(`線は意味の後の1本（実際: ${all}）`);
const onlyMeaning = draw({ ...labels, meaning, explanation: {} });
if (onlyMeaning.includes("term-hint__stage--ruled")) errors.push(`意味だけなら線を引かない（実際: ${onlyMeaning}）`);
const legacy = draw({ ...labels, meaning, explanation: "混ざった説明" });
if (legacy.includes("読み方") || !order(legacy, ["意味の文", "混ざった説明"])) errors.push(`文字列の説明は小見出しなしで意味の後（実際: ${legacy}）`);
const noReading = draw({ ...labels, explanation: { verified: "確かめた文" } });
if (noReading.includes("読み方") || !noReading.includes("確かめた事")) errors.push(`無い段の小見出しは出さない（実際: ${noReading}）`);
if (draw({ ...labels, explanation: "説明です" }) !== "<div>説明です</div>") errors.push("意味も期間も無ければ説明だけ（今までどおり）");
if (errors.length > 0) {
  console.error(`verify-term-hint-stages: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-term-hint-stages: OK");
