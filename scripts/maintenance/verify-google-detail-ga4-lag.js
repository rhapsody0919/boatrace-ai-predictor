/**
 * GA4 の日別（ga4_daily.json）が GSC より新しい日（既定2日前）まで取られ、着地 sessions ÷ GSC クリックの比は GSC の末日の窓で出ることを守る。
 * API・ファイルには触れない（日付の計算とメモリの行だけ）。
 */
import { dailyDatesFor, ga4DailyDatesFor } from "./google-detail-collect.js";
import { ga4DailyQueries, pvWeekLines } from "../lib/growth/ga4Daily.js";

const failures = [];
let checked = 0;
const check = (name, ok, detail = "") => {
  checked += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
};
const threw = (fn) => {
  try {
    fn();
    return "";
  } catch (e) {
    return e.message;
  }
};

// 1. 日付: 12/7 07:47 JST（PT 12/6）の回で、GSC は 12/3・GA4 は 12/4 まで
const cfg = { timezone: "America/Los_Angeles", lagDays: 3, dailyDays: 60 };
const now = new Date("2026-12-06T22:47:00Z");
const gsc = dailyDatesFor(now, cfg);
const ga4 = ga4DailyDatesFor(now, cfg);
check("GSC は3日前まで", gsc.at(-1) === "2026-12-03", gsc.at(-1));
check("GA4 は既定で2日前まで", ga4.at(-1) === "2026-12-04", ga4.at(-1));
check("GA4 も dailyDays 日", ga4.length === 60, String(ga4.length));
check("ga4LagDays で変えられる", ga4DailyDatesFor(now, { ...cfg, ga4LagDays: 1 }).at(-1) === "2026-12-05");
check("GA4 の待ちは1以上", threw(() => ga4DailyDatesFor(now, { ...cfg, ga4LagDays: 0 })).includes("lagDays は1以上"));
check("GSC の待ちは今までどおり3以上", threw(() => dailyDatesFor(now, { ...cfg, lagDays: 2 })).includes("lagDays は3以上"));

// 2. 比の窓: GA4 の末日 11/25・GSC の末日 11/24 なら、比は 11/18〜11/24 で出す（11/25 の sessions を入れない）
const day = (from, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
const series = Object.fromEntries(ga4DailyQueries("h").map((q) => [q.name, []]));
series.pv_total = Array.from({ length: 35 }, (_, i) => ({ date: day("2026-10-22", i).replaceAll("-", ""), sessionDefaultChannelGroup: "Direct", screenPageViews: 1 }));
series.landing_total = Array.from({ length: 8 }, (_, i) => ({ date: day("2026-11-18", i).replaceAll("-", ""), sessions: i === 7 ? 100 : 4 }));
const clicks = Array.from({ length: 7 }, (_, i) => ({ date: day("2026-11-18", i), page: "https://www.boat-ai.jp/blog/a", clicks: 2, impressions: 9 }));
const lines = pvWeekLines({ meta: { from: "2026-10-22", to: "2026-11-25", ga4_timezone: null }, series }, clicks).join("\n");
check("比は GSC の末日の窓", lines.includes("（GSC の末日 2026-11-24 までの7日）: 今週 2.00"), lines);
check("PV の窓は GA4 の末日", lines.includes("今週 2026-11-19〜2026-11-25"), lines);
const same = pvWeekLines({ meta: { from: "2026-10-22", to: "2026-11-24", ga4_timezone: null }, series }, clicks).join("\n");
check("末日が同じなら今までどおり", same.includes("（GSC の末日 2026-11-24 までの7日）: 今週 2.00"), same);

if (failures.length > 0) {
  console.error(`verify-google-detail-ga4-lag: ${failures.length}/${checked} 件落ちた\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`verify-google-detail-ga4-lag: OK（${checked} 件）`);
