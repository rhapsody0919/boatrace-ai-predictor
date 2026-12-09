#!/usr/bin/env node
/**
 * 「?」の部品（TermHintButton）に画面の側で組んだ説明（explanation）を渡すと、訳の termHints.* が無くても「?」を出し、押すと渡した段（読み方・確かめた事）が出ることの検査
 * 状態で文が変わる今節タブの注記を「?」へ移すための口（indicator-parts/plan.md §14）。渡さなければ今までどおり訳の無い用語は出さない
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const here = path.dirname(fileURLToPath(import.meta.url));
const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });

// 訳は鍵をそのまま返し、termHints は1つも無い（渡した説明だけで出ることを見る）
const I18N = "export const useTranslation = () => ({ t: (k) => k, i18n: { exists: () => false } });";
const out = await build({
  entryPoints: [path.join(here, "../../src/components/race/TermHintButton.jsx")], bundle: true, write: false, format: "cjs",
  platform: "node", packages: "external", jsx: "automatic",
  plugins: [{ name: "i18n", setup(b) {
    b.onResolve({ filter: /^react-i18next$|\.css$/ }, (a) => ({ path: a.path, namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ loader: "js", contents: a.path === "react-i18next" ? I18N : "" }));
  } }],
});
const mod = { exports: {} };
const require = createRequire(import.meta.url);
new Function("require", "module", "exports", out.outputFiles[0].text)(require, mod, mod.exports);
const TermHintButton = mod.exports.default;
const { createElement } = require("react");
const { act } = require("react");
const { createRoot } = require("react-dom/client");

async function mount(props) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(TermHintButton, props)));
  return { host, unmount: () => act(async () => root.unmount()) };
}

const errors = [];
const given = { reading: "点線より上が目安内。", verified: "効き目は未検証の参考の値。" };
const withProp = await mount({ termKey: "noSuchTerm", explanation: given });
const button = withProp.host.querySelector(".term-hint__button");
if (!button) errors.push("説明を渡せば、訳の termHints が無くても「?」を出す");
else {
  await act(async () => button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  const pop = document.querySelector(".term-hint__popover")?.textContent ?? "";
  for (const want of ["termHintReadingLabel", given.reading, "termHintVerifiedLabel", given.verified])
    if (!pop.includes(want)) errors.push(`押すと渡した段を出す（「${want}」が無い。実際: ${pop}）`);
}
await withProp.unmount();
const without = await mount({ termKey: "noSuchTerm" });
if (without.host.querySelector(".term-hint__button")) errors.push("説明を渡さず訳も無い用語は「?」を出さない（今までどおり）");
await without.unmount();

if (errors.length > 0) {
  console.error(`verify-term-hint-explanation-prop: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-term-hint-explanation-prop: OK");
