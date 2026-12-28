#!/usr/bin/env node
/**
 * ボット向け /today の注目レースが人の画面と同じ選び方（崩れやすいレース・締切前を優先）で、朝の保存の理由の文をボットにだけ出さないこと
 *
 * 人の画面は 2026-12-19 から featuredRowOf で選び直すのに、ボット向けは朝の保存の行と理由の文のままで、
 * 日中の照合が 12/20 から毎日落ちた（2026-12-29）。材料は合成。ネットワークに繋がない。
 */
import { buildTodayModel } from "../lib/sns/todayModel.js";
import { buildInCautionNotes } from "../../src/pure/todayInCautionNotes.js";
import { respondTodayPage } from "../../api/_lib/botToday.js";

const DATE = "2026-12-28";
const failures = [];
let checked = 0;
function check(label, actual, expected) {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${label}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`);
  }
}

const race = (venue, no, start) => ({
  race_id: `${DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  venue_code: venue,
  race_number: no,
  start_time: start,
});
const races = [race(1, 3, "11:00:00"), race(2, 5, "15:00:00"), race(3, 7, "16:00:00")];
const notesOf = (levels) => ({
  inCaution: buildInCautionNotes({
    races,
    inCautionMap: new Map(
      races.map((r, i) => [r.race_id, { pct: [80, 70, 40][i], n: 100, level: levels[i] }]),
    ),
  }),
});
const morning = { section: "featured", ...race(4, 1, "10:00:00"), reason: "朝の理由の文" };
const featured = (notes, nowHHMM, reason = morning.reason) =>
  buildTodayModel(
    { day: { generated_at: `${DATE}T05:30:00+09:00`, notes }, rows: [{ ...morning, reason }] },
    { date: DATE, t: (k) => k, nowHHMM },
  ).featured;

const high = notesOf(["high", "high", "low"]);
check("締切前は注意度が一番高いレース・理由の文は無い", featured(high, "08:00"), {
  race: "venues.1 3R",
  deadline: "締切 11:00",
  href: `/race/${races[0].race_id}`,
  reason: null,
});
check("締切を過ぎたら次の崩れやすいレース", featured(high, "12:00")?.href, `/race/${races[1].race_id}`);
check("全部締切後は締切後も含めて選ぶ", featured(high, "23:00")?.href, `/race/${races[0].race_id}`);
check("崩れやすいレースが無い日は出さない", featured(notesOf(["low", "mid", "low"]), "08:00"), null);
check("注意度の無い日は朝の行と理由のまま", featured({}, "08:00")?.reason, "朝の理由の文");
check(
  "人の画面が隠すイン崩れ指数の理由は出さない",
  featured({}, "08:00", "イン崩れ指数は70%です")?.reason,
  null,
);

// ---- 配線: 関数の時計から JST の時刻で選ぶ（03:00Z = 12:00 JST。渡し忘れ・UTC なら 11:00 締切の 3R になる） ----
const res = await respondTodayPage(
  { method: "GET" },
  {
    getDigest: async () => ({ day: { generated_at: `${DATE}T05:30:00+09:00`, notes: high }, rows: [] }),
    now: () => Date.parse(`${DATE}T03:00:00Z`),
    getT: async () => (k) => k,
    getSiteJsonLd: async () => [],
  },
);
const featuredHtml = res.body.split("<h2>今日の注目レース</h2>")[1]?.split("</section>")[0] ?? "";
check("配線: 応答は 200", res.status, 200);
check("配線: JST の 12:00 で締切前の 5R を選ぶ", featuredHtml.includes(`href="/race/${races[1].race_id}"`), true);
if (failures.length > 0) {
  console.error(`❌ verify-bot-today-featured: ${failures.length}件の失敗（${checked}件中）`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`✅ verify-bot-today-featured: ${checked}件すべて通過`);
