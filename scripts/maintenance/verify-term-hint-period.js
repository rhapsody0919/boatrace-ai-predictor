#!/usr/bin/env node
/**
 * 「?」の吹き出しの中身（TermHintPopoverBody）の検査。period があれば頭に「集計期間: …」の1行を説明より前に出し、
 * 無ければ説明だけを今までどおり出す（既存の「?」を変えない。plan.md §14 案B、オーナー 2026-11-30）
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = await build({
  entryPoints: [path.join(here, "../../src/components/race/TermHintPopoverBody.jsx")],
  bundle: true, write: false, format: "cjs", platform: "node", packages: "external", jsx: "automatic",
});
const mod = { exports: {} };
new Function("require", "module", "exports", out.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const Body = mod.exports.default;
const draw = (props) => renderToStaticMarkup(createElement("div", null, createElement(Body, props)));

const errors = [];
const plain = draw({ explanation: "説明です" });
if (plain !== "<div>説明です</div>") errors.push(`period が無いときは説明だけ（実際: ${plain}）`);
const withPeriod = draw({ explanation: "説明です", period: "2025/12/1〜2026/11/30", periodLabel: "集計期間" });
if (!withPeriod.includes("集計期間</strong>: 2025/12/1〜2026/11/30")) errors.push(`頭に「集計期間: …」の1行（実際: ${withPeriod}）`);
if (withPeriod.indexOf("term-hint__period") > withPeriod.indexOf("説明です")) errors.push("期間の1行は説明より前");
if (errors.length > 0) {
  console.error(`verify-term-hint-period: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-term-hint-period: OK");
