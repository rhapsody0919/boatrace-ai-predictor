#!/usr/bin/env node
/**
 * モータ情報の一覧の1着率の見出しの期間: 行の stats_period_start（会場公式の集計の始まりの日）が全艇で同じなら見出しの下に「会場公式の集計（M/D〜）」と日付を書き、無い・ずれているなら日付を書かず「?」に「期間は会場の集計によります。入れ替え前のモーターの走を含むことがあります」の断りを置く（#4066 のファン評価 P2、オーナー決定 2026-12-02）。
 * 行を組む pastMotorRows・recalcMotorRows が stats_period_start を通すことと、純関数 commonStatsPeriodStart、描いた見出し（MotorListHead）で見る（DB・ネット不要）。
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

// 行を組む関数が会場公式の集計の始まりの日を通す
{
  const rows = [{ racer_id: 1, motor_2rate: 40 }, { racer_id: 2, motor_2rate: 30 }];
  const stats = [{ raceCount: 20, statsPeriodStart: "2026-10-01" }, { raceCount: 10, statsPeriodStart: null }];
  const past = pastMotorRows(rows, stats, new Map());
  check("過去レースの行に stats_period_start を通す（無ければ付けない）", past[0].stats_period_start === "2026-10-01" && !("stats_period_start" in past[1]), JSON.stringify(past.map((r) => r.stats_period_start)));
  const recalc = recalcMotorRows(rows, [null, null], stats, new Map());
  check("当日以降の行にも stats_period_start を通す（無ければ付けない）", recalc[0].stats_period_start === "2026-10-01" && !("stats_period_start" in recalc[1]));
}

// 見出しに書く日は、会場公式の成績が付いた行が全部同じ日のときだけ
check("全艇が同じ日なら、その日を返す", commonStatsPeriodStart([{ race_count: 3, stats_period_start: "2026-10-01" }, { race_count: 5, stats_period_start: "2026-10-01" }]) === "2026-10-01");
check("成績の無い行（race_count が null）は数えない", commonStatsPeriodStart([{ race_count: 3, stats_period_start: "2026-10-01" }, { race_count: null, stats_period_start: null }]) === "2026-10-01");
check("1行でも日が無いと null（日付を書かない）", commonStatsPeriodStart([{ race_count: 3, stats_period_start: "2026-10-01" }, { race_count: 5, stats_period_start: null }]) === null);
check("日がずれていると null", commonStatsPeriodStart([{ race_count: 3, stats_period_start: "2026-10-01" }, { race_count: 5, stats_period_start: "2026-10-08" }]) === null);
check("成績のある行が無いと null", commonStatsPeriodStart([{ race_count: null }]) === null && commonStatsPeriodStart([]) === null);

await i18next.use(initReactI18next).init({
  lng: "ja",
  resources: { ja: { common: ja } },
  defaultNS: "common",
  ns: ["common"],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

const base = { firstMeet: false, showVenueRank: false, officialMode: false, periodDays: 90, clippedByGeneration: false, generationStart: "2026-04-16", hasPretest: true, showFirstPlaceRate: true, showFinalCount: true, showChampionshipCount: true };
const head = async (extra) => {
  const view = await renderJsx(ROW_LIST, { ...base, ...extra }, { exportName: "MotorListHead" });
  const th = [...view.container.querySelectorAll("th")].find((x) => x.textContent.startsWith("1着率"));
  const out = { period: th?.querySelector(".motor-head-period")?.textContent.replace("​", ""), hasHint: Boolean(th?.querySelector(".term-hint")), text: th?.textContent };
  await view.unmount();
  return out;
};

const withDate = await head({ firstPlaceStatsStart: "2026-10-01" });
check("集計の始まりの日があると、見出しの下は「会場公式の集計（10/1〜）」。「入れ替え後」とは書かない", withDate.period === "会場公式の集計（10/1〜）" && !withDate.text.includes("入れ替え後"), withDate.text);
check("日付があるときは「?」の断りを出さない", withDate.hasHint === false);

const noDate = await head({ firstPlaceStatsStart: null });
check("集計の始まりの日が無いと、見出しの下は今のまま「会場公式の集計」で日付を書かない", noDate.period === "会場公式の集計" && !/\d+\/\d+/.test(noDate.text), noDate.text);
check("日付が無いときは見出しに「?」が付く", noDate.hasHint === true);

// 「?」の中身の訳（4言語）と、日付の差し込み
check("「?」の文は「期間は会場の集計によります。入れ替え前のモーターの走を含むことがあります」", ja.termHints.motorFirstRatePeriod === "期間は会場の集計によります。入れ替え前のモーターの走を含むことがあります");
for (const [lang, res] of Object.entries({ ja, en, ko, "zh-TW": zhTW })) {
  check(`${lang}: 日付つきの見出しの訳に {{date}} がある`, res.analysis.motor.firstPlaceRateSourceSince?.includes("{{date}}"));
  check(`${lang}: 「?」の断りの訳がある`, Boolean(res.termHints.motorFirstRatePeriod));
}

if (failures > 0) {
  console.error(`verify-motor-first-rate-period: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-first-rate-period: OK");
