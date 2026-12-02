#!/usr/bin/env node
/**
 * 会場ページの決まり手の表の「全国」の列の見出しに「?」（termHints.venueNationalTechnique）を置き、見出しの字は「全国」のままにすることを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §3.2 の2・§3.3・§7 の4 の後半）。全国の列の値はこの会場を含む全24会場の合計
 * （src/data/venueSummaryStats.js の national.races は24会場の races の和）だが、画面に説明が無かった。名前と値は変えない。
 * 進入コース別の表は見出しに既に「?」（venueCourseBar）があるので、そちらの文に足す（別の PR）。
 * 表（VenueTechniqueTable）を本物の i18next と試験の訳・試験の値で描き、「全国」の見出しの「?」を押して、
 * 出る吹き出しが venueNationalTechnique の文であることを見る。4言語に同じキーがあることは verify-i18n-consistency.js が見る。
 * DB 接続は不要。使い方: node scripts/maintenance/verify-venue-national-hint.js
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";

// 試験の訳。吹き出しの文は、どのキーを引いたかが分かる印にする
const HINT_MARK = "印: 全国の吹き出し";
const OTHER_MARK = "印: 別の吹き出し";
const resources = {
  venueCharacteristics: {
    techniqueTitle: "決まり手",
    techniqueName: "決まり手",
    techniqueVenue: "この会場",
    techniqueNational: "全国",
    megumareNote: "恵まれ {{count}}",
  },
  techniques: { nige: "逃げ", sashi: "差し", makuri: "まくり", makurizashi: "まくり差し", nuki: "抜き" },
  termHints: { venueNationalTechnique: HINT_MARK, venueCourseBar: OTHER_MARK },
  termHintLabel: "説明",
};
await i18n.use(initReactI18next).init({
  lng: "ja",
  defaultNS: "common",
  ns: ["common"],
  resources: { ja: { common: resources } },
  interpolation: { escapeValue: false },
});

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

// 試験の値（形は src/data/venueSummaryStats.js の会場と全国）
const techniques = (k) =>
  Object.fromEntries(["nige", "sashi", "makuri", "makurizashi", "nuki", "megumare"].map((slug, i) => [slug, { rate: 10 * k + i, count: 100 * k + i }]));
const venue = { races: 2300, techniques: techniques(1) };
const national = { races: 55604, techniques: techniques(2) };

const table = await renderJsx(new URL("../../src/components/venue/VenueTechniqueTable.jsx", import.meta.url), {
  t: i18n.t.bind(i18n),
  venue,
  national,
});
const { document } = table;
const headers = [...document.querySelectorAll('[data-testid="venue-technique-table"] thead th')];
const nationalHead = headers.find((th) => th.textContent.startsWith("全国"));
const buttons = [...document.querySelectorAll('[data-testid="venue-technique-table"] thead .term-hint__button')];

check("「全国」の見出しがある", Boolean(nationalHead));
check("「全国」の見出しの字は「全国」のまま（「?」は兄弟の要素）", nationalHead?.childNodes[0]?.textContent === "全国");
check("見出しの「?」は「全国」の1つだけ", buttons.length === 1 && Boolean(nationalHead?.contains(buttons[0])));

const button = nationalHead?.querySelector(".term-hint__button");
let text = "";
if (button) {
  await table.act(() => button.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
  text = document.querySelector(".term-hint__popover")?.textContent ?? "";
}
check("押すと venueNationalTechnique の文が出る", text.includes(HINT_MARK) && !text.includes(OTHER_MARK));

// 値は今のまま（会場と全国の率を並べる）
const firstRow = [...document.querySelectorAll('[data-testid="venue-technique-table"] tbody tr')][0];
check("値は今のまま（逃げの行に会場 10%・全国 20%）", Boolean(firstRow?.textContent.includes("10") && firstRow?.textContent.includes("20")));

await table.unmount();

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
