#!/usr/bin/env node
/**
 * 勝率（着順点の平均。例 6.52）に「%」を付けた訳が4言語のどこにも無いこと（「勝率0%」は誤り。0.00 と書く。#4302 のファン評価で見つかった）。1着率・2連率・3連率は割合なので対象外。
 * src/locales/{ja,en,ko,zh-TW}/common.json の全ての文字列を見る（DB・ネット不要）。
 */
import fs from "node:fs";

// 言語ごとの「勝率 + 数 + %」。ja・zh-TW は「1着率」「2連率」等の「…率」を除くため、勝率の前が着・連・対でないことを見る
const PATTERNS = {
  ja: /(?<![着連対])勝率\s*[\d.]+\s*[%％]/u,
  "zh-TW": /(?<![着連對])勝率\s*[\d.]+\s*[%％]/u,
  ko: /승률\s*[\d.]+\s*%/u,
  en: /[\d.]+\s*%\s*win rate/iu,
};

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

// 判定の式そのものの確かめ（誤りの形は当たり、正しい形・割合の語は当たらない）
check("式: 「勝率0%」「승률 0%」「0% win rate」は当たる", PATTERNS.ja.test("勝率0%から") && PATTERNS["zh-TW"].test("從勝率0%開始") && PATTERNS.ko.test("승률 0%에서") && PATTERNS.en.test("a 0% win rate"));
check("式: 「勝率0.00」「1着率20%」「2連率35%」は当たらない", !PATTERNS.ja.test("勝率0.00から") && !PATTERNS.ja.test("1着率20%") && !PATTERNS.ja.test("2連率35%") && !PATTERNS.en.test("a 0.00 win rate"));

// 読み先は字のままのパスで書く（guard-weakening が読み先の訳を見つけられるように）
const LOCALES = {
  ja: new URL("../../src/locales/ja/common.json", import.meta.url),
  "zh-TW": new URL("../../src/locales/zh-TW/common.json", import.meta.url),
  ko: new URL("../../src/locales/ko/common.json", import.meta.url),
  en: new URL("../../src/locales/en/common.json", import.meta.url),
};
const hits = [];
for (const [lang, re] of Object.entries(PATTERNS)) {
  const walk = (node, path) => {
    if (typeof node === "string") {
      if (re.test(node)) hits.push(`${lang}${path}`);
    } else if (node && typeof node === "object") {
      for (const key of Object.keys(node)) walk(node[key], `${path}.${key}`);
    }
  };
  walk(JSON.parse(fs.readFileSync(LOCALES[lang], "utf8")), "");
}
check("4言語の訳に、勝率に % を付けた文が無い", hits.length === 0, hits.join(", "));

if (ng.length > 0) {
  console.error(`verify-win-rate-no-percent: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-win-rate-no-percent: OK");
