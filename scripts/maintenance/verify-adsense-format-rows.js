/**
 * AdSense の写しの形式別の行（ad_format_rows）が、既存の site_rows・ad_unit_rows を変えずに作られ、失敗は warnings に入ることを守る。
 * API は偽物（本物の AdSense には繋がない）。
 */
import { collectAdFormatRows, collectAdsense, FORMAT_DIMS, METRICS } from "../lib/growth/adsenseDaily.js";

const failures = [];
const check = (name, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    failures.push(`${name}: 期待 ${JSON.stringify(expected)} 実際 ${JSON.stringify(actual)}`);
};
const header = (dims) => [...dims, ...METRICS].map((name) => ({ name }));
const cells = (...v) => ({ cells: v.map((value) => ({ value })) });
const result = (dims, rows) => ({ headers: header(dims), rows, totalMatchedRows: String(rows.length) });
const m = ["1.5", "10", "150", "20", "1", "0.9"];
const fake = ({ failFormat = false } = {}) => ({
  calls: [],
  accounts: {
    list: async () => ({ data: { accounts: [{ name: "accounts/pub-x", timeZone: { id: "Asia/Tokyo" } }] } }),
    reports: {
      generate: async (p) => {
        if (p.dimensions.join() === FORMAT_DIMS.join()) {
          if (failFormat) throw Object.assign(new Error("incompatible dimensions"), { response: { status: 400 } });
          return { data: result(FORMAT_DIMS, [cells("2026-12-06", "ANCHOR", "ca-pub-x:1", ...m), cells("2026-12-06", "ON_PAGE", "AD_UNIT", ...m)]) };
        }
        if (p.dimensions.length === 1) return { data: result(["DATE"], [cells("2026-12-06", ...m)]) };
        return { data: result(p.dimensions, [cells("2026-12-06", "u1", "raceEnd", ...m)]) };
      },
    },
  },
});
const now = new Date("2026-12-06T21:00:00Z");

const base = await collectAdsense(fake(), { days: 3 }, now);
const before = JSON.stringify(base);
const ok = await collectAdFormatRows(fake(), base.meta);
check("形式の行ができる", ok.rows.map((r) => [r.date, r.ad_format_code, r.ad_placement_code, r.estimated_earnings, r.clicks]), [
  ["2026-12-06", "ANCHOR", "ca-pub-x:1", 1.5, 1],
  ["2026-12-06", "ON_PAGE", "AD_UNIT", 1.5, 1],
]);
check("要求は日×形式×配置", FORMAT_DIMS, ["DATE", "AD_FORMAT_CODE", "AD_PLACEMENT_CODE"]);
check("既存の2つは形式の取得で変わらない", JSON.stringify(base), before);
check("既存の2つの列は従来のまま", [Object.keys(base.site_rows[0])[0], Object.keys(base.ad_unit_rows[0]).slice(0, 3)], ["date", ["date", "ad_unit_id", "ad_unit_name"]]);

const ng = await collectAdFormatRows(fake({ failFormat: true }), base.meta);
check("失敗なら rows は null で理由が warnings に入る", [ng.rows, ng.warnings.length, /400.*incompatible/.test(ng.warnings[0])], [null, 1, true]);
const bad = await collectAdFormatRows({ accounts: { reports: { generate: async () => ({ data: result(["DATE"], []) }) } } }, base.meta);
check("列が違う応答も warnings に入る", [bad.rows, /列が頼んだ物と違う/.test(bad.warnings[0])], [null, true]);

if (failures.length > 0) {
  console.error("NG: AdSense の形式別の行");
  for (const x of failures) console.error(`  - ${x}`);
  process.exit(1);
}
console.log("OK: AdSense の形式別の行");
