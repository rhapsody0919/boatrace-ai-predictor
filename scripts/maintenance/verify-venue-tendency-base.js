#!/usr/bin/env node
/**
 * 会場の枠番別傾向の表: 「データ不足」を出さず、決まり手・負け方は「名前／率／N件中／n件」、発走率・展示転換は率と「N件中」で出し、
 * 母数が30件未満の値は灰の字にする（束14）。同数の1位は名前を全部並べて「各」を付ける。描いた表の DOM で見る（DB・ネット不要）。
 * オーナーのまとめC の承認（2026-12-02）。375px で6列がはみ出さないことは e2e/layout/venue-tendency-layout.spec.js。
 */
import { createElement } from "react";
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import ja from "../../src/locales/ja/common.json" with { type: "json" };

const ROUTER = new URL(import.meta.resolve("react-router-dom"));
const TABLE = new URL("../../src/components/race/VenueTendencyPanelTable.jsx", import.meta.url);

let failures = 0;
const check = (name, ok, detail = "") => {
  if (ok) console.log(`✅ ${name}`);
  else {
    failures++;
    console.error(`❌ ${name} ${detail}`);
  }
};

await i18next.use(initReactI18next).init({
  lng: "ja",
  resources: { ja: { common: ja } },
  defaultNS: "common",
  ns: ["common"],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

const tech = (technique, count, total) => ({ technique, count, percentage: (count / total) * 100 });
const props = {
  venueCode: 21,
  raceId: "2026-12-02-21-12",
  techniqueByBoat: {
    1: { total_races: 303, techniques: [tech("逃げ", 289, 303), tech("抜き", 8, 303)] },
    5: { total_races: 21, techniques: [tech("まくり差し", 12, 21), tech("まくり", 6, 21)] },
    6: { total_races: 11, techniques: [tech("まくり", 4, 11), tech("まくり差し", 4, 11), tech("差し", 3, 11)] },
  },
  losingByBoat: { 1: { total_races: 68, techniques: [tech("まくり", 28, 68)] } },
  topStartByBoat: new Map([[1, { race_count: 468, top_start_rate: 21.4 }], [2, { race_count: 12, top_start_rate: 25 }]]),
  exhibitionTopByBoat: new Map([[1, { fastest_count: 101, win_rate_when_fastest: 74.3 }]]),
};

// 描く前に MemoryRouter を1度描いて module hooks（.jsx の変換）を登録してから、部品を読む
const boot = await renderJsx(ROUTER, { children: null }, { exportName: "MemoryRouter" });
await boot.unmount();
const Table = (await import(TABLE.href)).default;
const view = await renderJsx(ROUTER, { children: createElement(Table, props) }, { exportName: "MemoryRouter" });
const rows = [...view.container.querySelectorAll("tbody tr")];
const cell = (row, boat) => rows[row].querySelectorAll("td")[boat];
const lines = (td) => [...td.querySelectorAll(".vtp-name, .vtp-rate, .vtp-n")].map((e) => e.textContent.replaceAll("\u200b", ""));
const grey = (td) => td.querySelector(".vtp-value")?.classList.contains("is-low-sample") ?? false;

check("「データ不足」を出さない", !view.container.textContent.includes("データ不足"));
check("決まり手 1号艇（母数303）: 逃げ／95%／303件中／289件。灰にしない", lines(cell(0, 1)).join("|") === "逃げ|95%|303件中|289件" && !grey(cell(0, 1)), lines(cell(0, 1)).join("|"));
check("決まり手 5号艇（母数21）: 名前／57%／21件中／12件。30件未満は灰の字", lines(cell(0, 5)).join("|") === "まくり差し|57%|21件中|12件" && grey(cell(0, 5)), lines(cell(0, 5)).join("|"));
check("同数の1位は名前を全部並べ、率と件数に「各」（6号艇）。灰の字", lines(cell(0, 6)).join("|") === "まくり・|まくり差し|各36%|11件中|各4件" && grey(cell(0, 6)), lines(cell(0, 6)).join("|"));
check("負け方も同じ形（母数68）。灰にしない", lines(cell(2, 1)).join("|") === "まくり|41%|68件中|28件" && !grey(cell(2, 1)), lines(cell(2, 1)).join("|"));
check("発走率は率と「N件中」だけ（件数の行は無い）。母数12は灰", lines(cell(1, 2)).join("|") === "25%|12件中" && grey(cell(1, 2)) && lines(cell(1, 1)).join("|") === "21%|468件中" && !grey(cell(1, 1)));
check("展示転換は率と「N件中」", lines(cell(3, 1)).join("|") === "74%|101件中");
check("データの無い枠は「—」", cell(0, 2).textContent === "—");
await view.unmount();

// 「?」: 母数が30件未満は灰の字（偶然でぶれやすい）を書く。訳の全体では、母数を「N件中」と書き、「n/N」の形・旧の「データ不足」の言い方を使わない
const hint = ja.termHints.venueTendencyBase ?? "";
check("見出しの「?」に「母数が30件未満の値は灰の字（偶然でぶれやすい）」を書く", hint.includes("母数が30件未満の値は灰の字です（偶然でぶれやすい）"));
const texts = JSON.stringify(ja);
check("件数の訳に「{{n}}/{{total}}」の形（n/N。日付に読める）が無い", !/\{\{(n|total|runs)\}\}\s*\/\s*\{\{(n|total|runs)\}\}/.test(texts));
check("表の母数の訳は「{{n}}件中」・同数の1位は「各{{n}}件」「各{{n}}%」", ja.venueTendency.sampleTotal === "{{n}}件中" && ja.venueTendency.sampleCountEach === "各{{n}}件" && ja.venueTendency.rateEach === "各{{n}}%");

if (failures > 0) {
  console.error(`verify-venue-tendency-base: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-venue-tendency-base: OK");
