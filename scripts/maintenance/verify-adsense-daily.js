/**
 * AdSense の毎朝の取得（scripts/lib/growth/adsenseDaily.js）の期間・行の形・列違い/切れ/失敗で書かないことを守る。
 * API は偽物（本物の AdSense には繋がない）。
 */
import { adsenseRange, collectAdsense, METRICS, reportParams, toRows } from "../lib/growth/adsenseDaily.js";

const failures = [];
let checked = 0;
const check = (name, actual, expected) => {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    failures.push(`${name}: 期待 ${JSON.stringify(expected)} 実際 ${JSON.stringify(actual)}`);
};
const rejects = async (name, fn, pattern) => {
  checked += 1;
  try {
    await fn();
    failures.push(`${name}: 投げなかった`);
  } catch (e) {
    if (!pattern.test(e.message)) failures.push(`${name}: 違う文 ${e.message}`);
  }
};

// JST 2026-12-07 06:00 は UTC 12/6 21:00。末日は JST の昨日（今日の見積もりは取らない）
const now = new Date("2026-12-06T21:00:00Z");
check("期間は JST の昨日まで60日", adsenseRange(now, { timezone: "Asia/Tokyo", days: 60 }), { from: "2026-10-08", to: "2026-12-06" });
check("時間帯で暦日が変わる", adsenseRange(now, { timezone: "America/Los_Angeles", days: 1 }), { from: "2026-12-05", to: "2026-12-05" });
await rejects("days が不正なら止める", () => adsenseRange(now, { timezone: "Asia/Tokyo", days: 0 }), /adsense\.days/);

const p = reportParams("accounts/pub-x", { from: "2026-10-08", to: "2026-12-06" }, ["DATE"]);
check("要求の日付は year/month/day に分ける", [p["startDate.month"], p["startDate.day"], p["endDate.year"], p["endDate.day"]], [10, 8, 2026, 6]);
check("要求は CUSTOM・指標6つ・上限100000", [p.dateRange, p.metrics.length, p.limit], ["CUSTOM", 6, 100000]);

const header = (dims) => [...dims, ...METRICS].map((name) => ({ name }));
const cells = (...v) => ({ cells: v.map((value) => ({ value })) });
const unitResult = {
  headers: header(["DATE", "AD_UNIT_ID", "AD_UNIT_NAME"]),
  rows: [cells("2026-12-06", "ca-pub-x:1", "raceEnd", "1.5", "10", "150", "20", "1", "0.9")],
  totalMatchedRows: "1",
};
check("行は小文字の列名、指標は数", toRows(unitResult, ["DATE", "AD_UNIT_ID", "AD_UNIT_NAME"], "t"), [
  { date: "2026-12-06", ad_unit_id: "ca-pub-x:1", ad_unit_name: "raceEnd", estimated_earnings: 1.5, page_views: 10, page_views_rpm: 150, impressions: 20, clicks: 1, ad_requests_coverage: 0.9 },
]);
await rejects("列が頼んだ物と違えば止める", () => toRows({ ...unitResult, headers: header(["DATE"]) }, ["DATE", "AD_UNIT_ID", "AD_UNIT_NAME"], "t"), /列が頼んだ物と違う/);
await rejects("切れていたら止める", () => toRows({ ...unitResult, totalMatchedRows: "2" }, ["DATE", "AD_UNIT_ID", "AD_UNIT_NAME"], "t"), /2 行のうち 1 行/);

// 偽の client: accounts.list と reports.generate
const acct = (name, id = "Asia/Tokyo") => ({ name, timeZone: { id } });
const fake = ({ accounts = [acct("accounts/pub-x")], failUnit = false } = {}) => {
  const calls = [];
  return {
    calls,
    accounts: {
      list: async () => ({ data: { accounts } }),
      get: async ({ name }) => ({ data: acct(name, "America/Los_Angeles") }),
      reports: {
        generate: async (params) => {
          calls.push(params.dimensions.join("×"));
          if (params.dimensions.length === 1)
            return { data: { headers: [{ name: "DATE" }, { name: "ESTIMATED_EARNINGS", currencyCode: "JPY" }, ...METRICS.slice(1).map((name) => ({ name }))], rows: [cells("2026-12-06", "3", "100", "30", "200", "2", "0.95")], totalMatchedRows: "1" } };
          if (failUnit) throw Object.assign(new Error("boom"), { response: { status: 500 } });
          return { data: unitResult };
        },
      },
    },
  };
};
const ok = await collectAdsense(fake(), { days: 60 }, now);
check("全体と広告ユニット別の両方", [ok.site_rows.length, ok.ad_unit_rows.length, ok.meta.account, ok.meta.currency], [1, 1, "accounts/pub-x", "JPY"]);
check("期間はアカウントの時間帯（JST）の暦日", [ok.meta.from, ok.meta.to, ok.meta.days, ok.meta.timezone], ["2026-10-08", "2026-12-06", 60, "Asia/Tokyo"]);
const f = fake();
const got = await collectAdsense(f, { account: "pub-y", days: 1 }, now);
check("設定の account を get で引き、報告は2つ", [got.meta.account, ...f.calls], ["accounts/pub-y", "DATE", "DATE×AD_UNIT_ID×AD_UNIT_NAME"]);
check("アカウントの時間帯が PT なら PT の昨日", [got.meta.from, got.meta.timezone], ["2026-12-05", "America/Los_Angeles"]);
await rejects("アカウントの時間帯が返らなければ止める", () => collectAdsense(fake({ accounts: [{ name: "a" }] }), {}, now), /timeZone/);
await rejects("片方が落ちたら投げる（書かない）", () => collectAdsense(fake({ failUnit: true }), {}, now), /DATE×AD_UNIT: API 500/);
await rejects("アカウントが2件なら選ばせる", () => collectAdsense(fake({ accounts: [acct("a"), acct("b")] }), {}, now), /2 件/);

if (failures.length > 0) {
  console.error("NG: AdSense の毎朝の取得");
  for (const x of failures) console.error(`  - ${x}`);
  process.exit(1);
}
console.log(`OK: AdSense の毎朝の取得 ${checked}件`);
