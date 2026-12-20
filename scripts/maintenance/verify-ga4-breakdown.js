/**
 * GA4 の内訳の要求（ga4Breakdown.js）が Direct と host で絞り、日付×軸で数えだけを取り、過去分の窓が範囲を守ることを守る。
 * API には繋がない（純関数だけ）。
 */
import { breakdownWindow, ga4BreakdownQueries } from "../lib/growth/ga4Breakdown.js";

const failures = [];
let checked = 0;
const check = (name, actual, expected) => {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    failures.push(`${name}: 期待 ${JSON.stringify(expected)} 実際 ${JSON.stringify(actual)}`);
};
const throws = (name, fn) => {
  checked += 1;
  try {
    fn();
    failures.push(`${name}: 投げるはずが投げない`);
  } catch {
    /* 期待どおり */
  }
};

const qs = ga4BreakdownQueries("www.example.jp");
check("要求の名前", qs.map((q) => q.name), ["direct_by_device", "direct_by_os", "direct_by_city", "all_by_os"]);
check("軸は日付と1つ", qs.map((q) => q.dimensions), [
  ["date", "deviceCategory"],
  ["date", "operatingSystem"],
  ["date", "city"],
  ["date", "operatingSystem"],
]);
check("数えだけ", qs[0].metrics, ["screenPageViews", "sessions", "activeUsers", "newUsers"]);
const filters = (q) =>
  (q.dimensionFilter.andGroup?.expressions ?? [q.dimensionFilter]).map((e) => [e.filter.fieldName, e.filter.stringFilter.value]);
for (const q of qs.slice(0, 3))
  check(`${q.name} は host と Direct で絞る`, filters(q), [["hostName", "www.example.jp"], ["sessionDefaultChannelGroup", "Direct"]]);
check("all_by_os は host だけで絞る", filters(qs[3]), [["hostName", "www.example.jp"]]);
check("個人を指す軸を取らない", qs.flatMap((q) => q.dimensions).filter((d) => /id|ip/i.test(d)), []);

check("既定の窓は直近60日", breakdownWindow("2026-12-18"), { name: "breakdown", startDate: "2026-10-20", endDate: "2026-12-18" });
check("過去分の窓", breakdownWindow("2026-12-18", { from: "2026-08-01" }), { name: "breakdown", startDate: "2026-08-01", endDate: "2026-12-18" });
throws("from が末日より後", () => breakdownWindow("2026-12-18", { from: "2026-12-19" }));
throws("from の形が違う", () => breakdownWindow("2026-12-18", { from: "2026/08/01" }));
throws("窓が上限を超える", () => breakdownWindow("2026-12-18", { from: "2025-01-01" }));

if (failures.length) {
  console.error(`verify-ga4-breakdown: ${failures.length}/${checked} 件の失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-ga4-breakdown: ${checked} 件 OK`);
