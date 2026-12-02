#!/usr/bin/env node
/**
 * 基本情報タブの「今の値」の平均ST の題は、選んだ期（公式／今期／直近3ヶ月／直近1ヶ月）を名前に出すことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §4.2 の C1・§4.3 の1・§7 の5）。期が「公式」なら公式の期別成績、
 * ほかは当サイトの集計（F・L・欠場を外した走の平均）と、同じ「平均STの今の値」の題で中身が入れ替わっていた。
 * 名前だけを直し、値は変えない。推移の題（期を選ばない）とほかの指標の題は今のまま。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-basic-info-avgst-period-name.js
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { build as bundle } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ja = JSON.parse(readFileSync(path.join(ROOT, "src/locales/ja/common.json"), "utf8"));
// ja の訳を引き、{{x}} を埋める小さな t（verify-basic-info-trend.js の偽物と違い、字で照らす）
globalThis.__verifyT = (key, opts = {}) => {
  const raw = key.split(".").reduce((o, k) => o?.[k], ja);
  if (typeof raw !== "string") return key;
  return raw.replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? ""));
};
const stubPlugin = {
  name: "stubs",
  setup(build) {
    build.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "i18n", namespace: "stub" }));
    build.onResolve({ filter: /^\.\/[A-Za-z]+\.[a-z]+$/ }, (args) =>
      /\.jsx?$/.test(args.path) ? undefined : { path: "asset", namespace: "stub" },
    );
    build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents:
        args.path === "i18n"
          ? "export const useTranslation = () => ({ t: globalThis.__verifyT, i18n: { language: 'ja' } });"
          : "",
      loader: "js",
    }));
  },
};
const { outputFiles } = await bundle({
  entryPoints: [path.join(ROOT, "src/components/race/basic-info/BasicInfoTrend.jsx")],
  plugins: [stubPlugin],
  jsx: "automatic",
  bundle: true,
  packages: "external",
  platform: "node",
  format: "cjs",
  write: false,
});
const mod = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { ViewHead } = mod.exports;

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};
const title = (props) => {
  const html = renderToStaticMarkup(createElement(ViewHead, { setView: () => {}, ...props }));
  return html.match(/<p class="trc-title">([^<]*)<\/p>/)?.[1] ?? "";
};

check("公式: 「平均ST（公式）の今の値」", title({ view: "now", metric: "avgSt", period: "official" }) === "平均ST（公式）の今の値");
check("今期: 「平均ST（今期）の今の値」", title({ view: "now", metric: "avgSt", period: "term" }) === "平均ST（今期）の今の値");
check("直近3ヶ月: 「平均ST（直近3ヶ月）の今の値」", title({ view: "now", metric: "avgSt", period: "last3m" }) === "平均ST（直近3ヶ月）の今の値");
check("直近1ヶ月: 「平均ST（直近1ヶ月）の今の値」", title({ view: "now", metric: "avgSt", period: "last1m" }) === "平均ST（直近1ヶ月）の今の値");
check("推移の題は期を出さない", title({ view: "trend", metric: "avgSt", period: "term" }) === "平均STの推移（直近30走ごと）");
check("ほかの指標の題は今のまま", title({ view: "now", metric: "top2Rate", period: "term" }).startsWith(`${ja.basicInfo.metrics.top2Rate}の今の値`));

// 使い手が期を渡す（渡し忘れると公式でも自社でも「平均STの今の値」に戻る）
const tab = readFileSync(path.join(ROOT, "src/components/race/RaceBasicInfoTab.jsx"), "utf8");
check("RaceBasicInfoTab は ViewHead に選んだ期を渡す", /<ViewHead[^>]*period=\{filters\.period\}/s.test(tab));

// 4言語に名前の型がある（期の札を {{period}} で埋める）
for (const lang of ["ja", "en", "ko", "zh-TW"]) {
  const c = JSON.parse(readFileSync(path.join(ROOT, `src/locales/${lang}/common.json`), "utf8"));
  check(`${lang}: basicInfo.trend.avgStNamed に {{period}} がある`, /\{\{period\}\}/.test(c.basicInfo?.trend?.avgStNamed ?? ""));
}

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
