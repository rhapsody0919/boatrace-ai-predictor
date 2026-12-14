#!/usr/bin/env node
/**
 * モータ情報の一覧の1着率の見出しの期間: 行の stats_period_start（会場公式の集計の始まりの日）が全艇で同じなら見出しの下に「会場公式の集計（M/D〜）」と日付を書き、無い・ずれているなら日付を書かない。期間の断り「1着率は会場公式の集計です。期間は会場の集計によります。入れ替え前のモーターの成績を含むことがあります」は、1着率の見出しに新しい「?」を置かず、表の既存の1つの「?」（2連率の見出し）の文に足す（表の見出しの「?」は1つ。e2e/motor-rate-tiers.spec.js が決めている）（#4066 のファン評価 P2、オーナー決定 2026-12-02）。
 * 表の見出しの「?」の頭には、列の順に期間と出どころを1文ずつ書いた「集計期間: …」の1行を置く（M2、plan.md §14、オーナー承認 2026-12-11）。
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

const NOTE_JA = "1着率は会場公式の集計です。期間は会場の集計によります。入れ替えの直後で会場の集計がまだ替わっていない艇は、1着率・優出数・優勝数を「—」にしています";
const NOTE = {
  en: "The 1st-place rate is the venue's official total. Its period depends on the venue's totals. Right after a motor replacement, while the venue has not yet updated its totals, the rate shows \"—\".",
  ko: "1착률은 경기장 공식 집계입니다. 기간은 경기장의 집계에 따릅니다. 모터 교체 직후 경기장의 집계가 바뀌지 않은 동안은 「—」로 표시합니다.",
  "zh-TW": "第1名率為賽場官方統計。期間依賽場的統計而定。剛更換馬達、賽場統計尚未更新的艇，第1名率、優出數、優勝數以「—」表示。",
};

// 「?」の頭の集計期間の1行（M2、plan.md §14、オーナー承認 2026-12-11）。base（当日のレース・過去90日・切り詰めなし）で、列の順に1文ずつ
const R3_RECALC_JA = "3連率は機力指数と同じ期間。";
const R3_FRESH_JA = "3連率（※）は節時点でなく、入れ替え後からこのレースの直前まで（当サイト集計）。";
const PRETEST_JA = "前検は今節の前検日のタイムと順位。";
const PERIOD_JA = "集計期間: 2連率は入れ替えから節の初日まで（BOAT RACE公式の累計）。機力指数は過去90日のうち、このレースの直前まで。" + R3_RECALC_JA + PRETEST_JA;
const PERIOD = {
  en: "Period: The top-2 rate runs from the motor replacement to the first day of the series (BOAT RACE official cumulative). The power index covers the last 90 days up to just before this race. The top-3 rate covers the same period as the power index. The trial time and rank are from this series' trial day. 1st-place rate, Finals, Championships: the venue's official totals.",
  ko: "집계 기간: 2연대율은 모터 교체부터 시리즈 첫날까지(BOAT RACE 공식 누계). 기력 지수는 최근 90일 중 이 레이스 직전까지. 3연대율은 기력 지수와 같은 기간. 전검은 이번 시리즈 전검일의 타임과 순위. 1착률, 우승전 진출, 우승: 경기장 공식 사이트 집계.",
  "zh-TW": "統計期間: 2連率為更換馬達起至節次首日（BOAT RACE官方累計）。機力指數為近90天內，至本場比賽之前。3連率與機力指數為相同期間。前檢為本節前檢日的時間與名次。第1名率、優出數、優勝數為賽場官方網站統計。",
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
check("ja: 「?」の文は、2連率の読み方に続けて期間の断りと「入れ替えの直後は「—」」の1文（完全一致）", dated.popover === PERIOD_JA + "1着率・優出数・優勝数は会場公式サイトの集計（2026/10/01〜）。" + gapJa + NOTE_JA && undated.popover === PERIOD_JA + "1着率・優出数・優勝数は会場公式サイトの集計。" + gapJa + NOTE_JA, String(dated.popover));
const noRate = await head({ showFirstPlaceRate: false });
check("1着率の列が無いときは、集計期間の1行は1着率に触れず、続きは2連率の読み方だけ（期間の断りを出さない）", noRate.theadHints === 1 && noRate.popover === PERIOD_JA + "優出数・優勝数は会場公式サイトの集計。" + gapJa, String(noRate.popover));
{
  // 最初の節の2連率は自前の値（※）なので、公式の累計とは別の文。入れ替えの日が分からないときは日付を書かない
  const fresh = await head({ firstMeet: true, generationStart: null, showFirstPlaceRate: false, showFinalCount: false, showChampionshipCount: false });
  check("最初の節の集計期間は、2連率（※）を節時点でない当サイト集計と書き、機力指数・3連率・前検の文を続ける", fresh.popover?.startsWith("集計期間: 2連率（※）は節時点でなく、入れ替え後からこのレースの直前まで（当サイト集計）。機力指数は過去90日のうち、このレースの直前まで。" + R3_FRESH_JA + PRETEST_JA + "棒の下"), String(fresh.popover));
}
{
  // 機力指数の期間: 過去レース（公式の行）は入れ替え後の通算、当日のレースで入れ替えで切り詰めたときは入れ替えの日から、30日なら直近1ヶ月
  const cols = { showFirstPlaceRate: false, showFinalCount: false, showChampionshipCount: false };
  const past = await head({ ...cols, officialMode: true });
  const clipped = await head({ ...cols, clippedByGeneration: true });
  const month = await head({ ...cols, periodDays: 30 });
  const SINCE = "機力指数は2026/04/16の入れ替え以降、このレースの直前まで。";
  const R3_OFFICIAL_JA = "3連率は入れ替えから節の初日まで（BOAT RACE公式の累計）。";
  check("過去レースの3連率は、2連率と同じ公式の累計と書く（機力指数と同じ期間とは書かない）", past.popover?.includes(R3_OFFICIAL_JA) && !past.popover.includes("3連率は機力指数と同じ"), String(past.popover));
  // 最初の節は過去レースでも3連率が自前の値（motorRate3View）なので、2連率と同じく当サイト集計と書き、公式の累計とは書かない
  const freshPast = await head({ ...cols, officialMode: true, firstMeet: true, generationStart: null });
  check("最初の節の過去レースの3連率は、当サイト集計と書き、公式の累計とは書かない", freshPast.popover?.includes("3連率（※）は節時点でなく、入れ替え後からこのレースの直前まで（当サイト集計）。") && !freshPast.popover.includes("3連率は入れ替えから節の初日まで"), String(freshPast.popover));
  check("前検の列が無いと、前検の文を書かない", !(await head({ ...cols, hasPretest: false })).popover?.includes("前検は"));
  check("過去レースの機力指数は、入れ替えの日からの通算と書く", past.popover?.includes(SINCE + R3_OFFICIAL_JA + PRETEST_JA + "棒の下"), String(past.popover));
  check("当日のレースで期間を入れ替えで切り詰めたときも、入れ替えの日からと書く", clipped.popover?.includes(SINCE + R3_RECALC_JA + PRETEST_JA + "棒の下"), String(clipped.popover));
  check("当日のレースの直近1ヶ月は「直近1ヶ月のうち」", month.popover?.includes("機力指数は直近1ヶ月のうち、このレースの直前まで。" + R3_RECALC_JA + PRETEST_JA + "棒の下"), String(month.popover));
}
for (const [lang, res] of Object.entries({ en, ko, "zh-TW": zhTW })) {
  const h = await head({ firstPlaceStatsStart: null }, lang);
  const gap = res.termHints.motorOfficialRate2Gap;
  check(`${lang}: 「?」の文は、2連率の読み方に続けて期間の断りと「入れ替えの直後は「—」」の1文（完全一致）`, h.popover === PERIOD[lang] + gap + (lang === "zh-TW" ? "" : " ") + NOTE[lang], String(h.popover));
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
