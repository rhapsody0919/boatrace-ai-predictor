/**
 * 選手の平均ST（直近30走、racer_aggregated_stats.avg_st_last_30）の窓が v16 の st_mean30 と同じこと: 前日までの出走を新しい順に30、中止・欠場（ST の行が無い・欠）も窓の1枠、その中の F・L を外した平均（E-15、definition-unify Q3）
 *
 * 前は total_races と同じ数え方の30走（欠場・S0・L0・K0 を窓に数えない）で、思考アシスト・龍神ソナーの
 * 「平均ST（直近30走）」と窓がずれていた。DB・通信なし。
 * 実行: node scripts/maintenance/verify-racer-st-last30-window.js
 */
import { computeRacerStStats } from "../lib/racerStStats.js";

let failures = 0;
function check(label, pass, detail = "") {
  if (pass) console.log(`✅ ${label}`);
  else {
    failures++;
    console.error(`❌ ${label}${detail ? ` (${detail})` : ""}`);
  }
}

const day = (i) => {
  const d = new Date(Date.UTC(2026, 9, 1 + i));
  return d.toISOString().slice(0, 10);
};
// 古い順に 0..39 日目。0..9 は ST 0.30、10..39 は 0.15
const entries = [];
const timings = [];
for (let i = 0; i < 40; i += 1) {
  const race_id = `${day(i)}-12-01`;
  entries.push({ race_id, boat_number: 1 });
  timings.push({
    race_id,
    boat_number: 1,
    start_timing: i < 10 ? "0.30" : "0.15",
    is_flying: false,
    is_late_start: false,
    finish_mark: "1",
    official_finish_code: "01",
  });
}

// 1. 新しい側の28走が中止（ST の行が無い）なら、窓の30のうち ST があるのは2走だけ → 3走未満で null
{
  const cancelled = [];
  for (let i = 40; i < 68; i += 1)
    cancelled.push({ race_id: `${day(i)}-12-01`, boat_number: 1 });
  const s = computeRacerStStats([...entries, ...cancelled], timings);
  check(
    "中止の出走も窓の1枠に数える（28走が中止なら ST は2走だけで null）",
    s.avg_st_last_30 === null,
    `実際: ${s.avg_st_last_30}`,
  );
}

// 2. 欠場（成績コード K0、ST なし）と S0（選手責任の無い失格、ST あり）も窓の1枠。S0 の ST は平均に入る
{
  const extraE = [];
  const extraT = [];
  for (let i = 40; i < 50; i += 1) {
    const race_id = `${day(i)}-12-01`;
    extraE.push({ race_id, boat_number: 1 });
    extraT.push(
      i < 45
        ? {
            race_id,
            boat_number: 1,
            start_timing: null,
            is_flying: false,
            is_late_start: false,
            finish_mark: "欠",
            official_finish_code: "K0",
          }
        : {
            race_id,
            boat_number: 1,
            start_timing: "0.05",
            is_flying: false,
            is_late_start: false,
            finish_mark: "失",
            official_finish_code: "S0",
          },
    );
  }
  const s = computeRacerStStats(
    [...entries, ...extraE],
    [...timings, ...extraT],
  );
  // 窓 = 新しい10（K0 5・S0 5）＋ その前の20（0.15）。平均 = (5*0.05 + 20*0.15)/25 = 0.13
  check(
    "欠場・S0 も窓の1枠、S0 の ST は平均に入る（0.130）",
    s.avg_st_last_30 === 0.13,
    `実際: ${s.avg_st_last_30}`,
  );
}

// 3. before（JST の今日）以降の出走は窓に入れない
{
  const s = computeRacerStStats(entries, timings, { before: day(35) });
  // 窓 = 0..34 日目の新しい30 = 5..34。0.30 が5走・0.15 が25走 → 0.175
  check(
    "before より前の日の出走だけで窓をとる（0.175）",
    s.avg_st_last_30 === 0.175,
    `実際: ${s.avg_st_last_30}`,
  );
  const all = computeRacerStStats(entries, timings);
  check(
    "before が無ければ切らない（新しい30走は全て 0.15）",
    all.avg_st_last_30 === 0.15,
    `実際: ${all.avg_st_last_30}`,
  );
}

if (failures > 0) {
  console.error(`\n${failures}件の検証が失敗しました`);
  process.exit(1);
}
console.log("\nALL OK");
