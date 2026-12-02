#!/usr/bin/env node
/**
 * モータ情報の一覧の1着率の見出しの期間: 行の stats_period_start（会場公式の集計の始まりの日）が全艇で同じなら見出しの下に「会場公式の集計（M/D〜）」と日付を書き、無い・ずれているなら日付を書かない。期間の断り「1着率は会場公式の集計です。期間は会場の集計によります。入れ替え前のモーターの成績を含むことがあります」は、1着率の見出しに新しい「?」を置かず、表の既存の1つの「?」（2連率の見出し）の文に足す（表の見出しの「?」は1つ。e2e/motor-rate-tiers.spec.js が決めている）（#4066 のファン評価 P2、オーナー決定 2026-12-02）。
 * 会場公式の成績の形（statsPeriodStart）を pastMotorRows・recalcMotorRows に通し、commonStatsPeriodStart を経て描いた見出し（MotorListHead）の字と、「?」の中の文を完全一致で見る（DB・ネット不要）。
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import {
  commonStatsPeriodStart,
  pastMotorRows,
  recalcMotorRows,
} from "../../src/pure/raceMotorBreakdown.js";
import ja from "../../src/locales/ja/common.json" with { type: "json" };
import en from "../../src/locales/en/common.json" with { type: "json" };
import ko from "../../src/locales/ko/common.json" with { type: "json" };
import zhTW from "../../src/locales/zh-TW/common.json" with { type: "json" };

const ROW_LIST = new URL("../../src/components/analysis/MotorConditionListRow.jsx", import.meta.url);

let failures = 0;
const check = (name, ok, detail = "") => {
  if (ok) console.log(`✅ ${name}`);
  else {
    failures++;
    console.error(`❌ ${name} ${detail}`);
  }
};

const NOTE_JA = "1着率は会場公式の集計です。期間は会場の集計によります。入れ替え前のモーターの成績を含むことがあります";
// 一覧の1着率の「入れ替え前を含む」の付く条件と、付かない艇の読み方（#4118 のファン評価 P2、オーナー決定 2026-12-02 の続き）
const NOTE2_JA = "。1着率の「入れ替え前を含む」は、使用開始日からの日数では走れない数の走がある艇に付けています。付いていない艇も入れ替え前の走を含むことがあります";
const NOTE2 = {
  en: " The \u201cIncl. pre-replacement\u201d label on the 1st-place rate is shown on boats with more races than could be run in the days since the motor's start date. Boats without the label may also include pre-replacement races.",
  ko: " 1착률의 「교체 전 포함」은 사용 개시일부터의 일수로는 달릴 수 없는 수의 주행이 있는 정에 붙입니다. 붙지 않은 정도 교체 전 주행을 포함할 수 있습니다.",
  "zh-TW": "標示在第1名率的「含更換前」，是加在場次數超過自使用開始日起的天數所能比賽的數量的艇上。沒有標示的艇也可能包含更換前的場次。",
};
// 優出数・優勝数も同じ会場公式の集計で入れ替え前を含みうる断り（印は1着率だけ。取りまとめの決定 2026-12-03 (b)）
const NOTE3_JA = "。優出数・優勝数も同じ会場公式の集計で、入れ替え前を含むことがあります。この2つには印を付けていません";
const NOTE3 = {
  en: " Finals and Championships are also the venue's official totals and may include results from before the motor was replaced. The label is not shown on these two.",
  ko: " 우승전 진출·우승도 같은 경기장 공식 집계이며, 교체 전 모터의 성적이 포함될 수 있습니다. 이 둘에는 표시를 붙이지 않습니다.",
  "zh-TW": "優出數、優勝數也是賽場官方統計，可能包含更換前馬達的成績。這兩項未加標示。",
};
const NOTE = {
  en: "The 1st-place rate is the venue's official total. Its period depends on the venue's totals and may include results from before the motor was replaced.",
  ko: "1착률은 경기장 공식 집계입니다. 기간은 경기장의 집계에 따르며, 교체 전 모터의 성적이 포함될 수 있습니다.",
  "zh-TW": "第1名率為賽場官方統計。期間依賽場的統計而定，可能包含更換前馬達的成績。",
};

await i18next.use(initReactI18next).init({
  lng: "ja",
  resources: { ja: { common: ja }, en: { common: en }, ko: { common: ko }, "zh-TW": { common: zhTW } },
  defaultNS: "common",
  ns: ["common"],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

const base = { firstMeet: false, showVenueRank: false, officialMode: false, periodDays: 90, clippedByGeneration: false, generationStart: "2026-04-16", hasPretest: true, showFirstPlaceRate: true, showFinalCount: true, showChampionshipCount: true };
const entries = [{ racer_id: 1, motor_2rate: 40 }, { racer_id: 2, motor_2rate: 30 }, { racer_id: 3, motor_2rate: 20 }];
// 会場公式の成績の形（取得関数が返す camelCase）。行 → 共通の日 → 見出しと、製品の関数をつないで見る
const stat = (raceCount, statsPeriodStart) => ({ raceCount, firstPlaceCount: 3, finalCount: 0, championshipCount: 0, statsPeriodStart });
const startOf = (stats, builder) => {
  const rows = builder === "past" ? pastMotorRows(entries, stats, new Map()) : recalcMotorRows(entries, [null, null, null], stats, new Map());
  return commonStatsPeriodStart(rows);
};
// 描いた見出し: 1着率の見出しの字、その列と表の見出しの「?」の数、「?」の中の文
const head = async (extra, lng = "ja") => {
  await i18next.changeLanguage(lng);
  const view = await renderJsx(ROW_LIST, { ...base, ...extra }, { exportName: "MotorListHead" });
  const th = [...view.container.querySelectorAll("th")].find((x) => x.textContent.startsWith("1着率") || x.textContent.startsWith("1st-place"));
  const hints = [...view.container.querySelectorAll("thead .term-hint__button")];
  let popover = null;
  if (hints[0]) {
    await view.act(() => hints[0].click());
    popover = view.document.querySelector(".term-hint__popover")?.textContent ?? null;
  }
  const out = {
    period: th?.querySelector(".motor-head-period")?.textContent.replace("\u200b", ""),
    rateHeadHints: th ? th.querySelectorAll(".term-hint").length : -1,
    theadHints: hints.length,
    popover,
  };
  await view.unmount();
  await i18next.changeLanguage("ja");
  return out;
};

const same = [stat(20, "2026-10-01"), stat(10, "2026-10-01"), stat(5, "2026-10-01")];
const withGap = [stat(20, "2026-10-01"), stat(10, null), stat(5, "2026-10-01")];
const shifted = [stat(20, "2026-10-01"), stat(10, "2026-10-08"), stat(5, "2026-10-01")];
const noStats = [stat(20, "2026-10-01"), { raceCount: null, statsPeriodStart: null }, stat(5, "2026-10-01")];

for (const builder of ["past", "recalc"]) {
  check(`${builder}: 全艇が同じ日なら、その日が共通の日になる`, startOf(same, builder) === "2026-10-01");
  check(`${builder}: 会場公式の成績の無い艇（race_count が null）は数えず、残りが同じ日ならその日`, startOf(noStats, builder) === "2026-10-01");
  check(`${builder}: 1艇でも日が無いと共通の日は null`, startOf(withGap, builder) === null);
  check(`${builder}: 日がずれていると共通の日は null`, startOf(shifted, builder) === null);
}
{
  const rows = pastMotorRows(entries, withGap, new Map());
  check("行に通る日は分かる艇だけ（無い艇には付けない）", rows[0].stats_period_start === "2026-10-01" && !("stats_period_start" in rows[1]) && rows[2].stats_period_start === "2026-10-01", JSON.stringify(rows.map((r) => r.stats_period_start)));
}
check("成績のある行が無いと null", commonStatsPeriodStart([{ race_count: null }]) === null && commonStatsPeriodStart([]) === null);

// 見出し（ja）: 日がそろうと日付つき、そろわないと日付なし。どちらも見出しの「?」は表に1つ、1着率の見出しには置かない
const dated = await head({ firstPlaceStatsStart: startOf(same, "past") });
check("日がそろうと、見出しの下は「会場公式の集計（10/1〜）」。「入れ替え後」とは書かない", dated.period === "会場公式の集計（10/1〜）", String(dated.period));
const undated = await head({ firstPlaceStatsStart: startOf(withGap, "past") });
check("日がそろわないと、見出しの下は「会場公式の集計」で日付を書かない", undated.period === "会場公式の集計", String(undated.period));
check("表の見出しの「?」は日付の有無によらず1つで、1着率の見出しには置かない", dated.theadHints === 1 && undated.theadHints === 1 && dated.rateHeadHints === 0 && undated.rateHeadHints === 0, JSON.stringify([dated, undated]));

// 「?」の中: 1着率の列があるときだけ、既存の2連率の読み方の文に期間の断りが続く
const gapJa = ja.termHints.motorOfficialRate2Gap;
check("ja: 「?」の文は、2連率の読み方に続けて期間の断りと「入れ替え前を含む」の読み方と優出数・優勝数の断り（完全一致）", dated.popover === gapJa + NOTE_JA + NOTE2_JA + NOTE3_JA && undated.popover === gapJa + NOTE_JA + NOTE2_JA + NOTE3_JA, String(dated.popover));
const noRate = await head({ showFirstPlaceRate: false });
check("1着率の列が無いときは、「?」の文は2連率の読み方だけ（期間の断りを出さない）", noRate.theadHints === 1 && noRate.popover === gapJa, String(noRate.popover));
for (const [lang, res] of Object.entries({ en, ko, "zh-TW": zhTW })) {
  const h = await head({ firstPlaceStatsStart: null }, lang);
  const gap = res.termHints.motorOfficialRate2Gap;
  check(`${lang}: 「?」の文は、2連率の読み方に続けて期間の断りと「入れ替え前を含む」の読み方と優出数・優勝数の断り（完全一致）`, h.popover === gap + (lang === "zh-TW" ? "" : " ") + NOTE[lang] + NOTE2[lang] + NOTE3[lang], String(h.popover));
}
for (const [lang, res] of Object.entries({ ja, en, ko, "zh-TW": zhTW })) {
  check(`${lang}: 日付つきの見出しの訳は日付を {{date}} で差し込む`, res.analysis.motor.firstPlaceRateSourceSince?.includes("{{date}}"));
}

// 訳の本文に、日付の直書き・見出しの「?」用の別のキーを残さない
const allTexts = JSON.stringify([ja, en, ko, zhTW]);
check("訳に日付を直書きしない（日付は {{date}} で差し込む）", !allTexts.includes("（10/1〜）") && !allTexts.includes("(from 10/1)"));
check("1着率の見出し用の別の「?」の訳（motorFirstRatePeriod）を残さない", !allTexts.includes("motorFirstRatePeriod"));

if (failures > 0) {
  console.error(`verify-motor-first-rate-period: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-first-rate-period: OK");
