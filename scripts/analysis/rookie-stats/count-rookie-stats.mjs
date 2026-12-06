/**
 * 新人・若手（直近6期）の「デビューからの伸び」を数える（SNS の最初の領域の材料、マーケの取りまとめ 2026-12-06、data-scientist 審査済み）。
 * 本番 DB は読み取り専用ロール claude_ro だけで読む（ADR-0096、scripts/lib/roQuery.js）。書き込みはしない。
 *
 * 数えるもの（全国の新人をまとめた値だけ。個人の値は出さない）
 * - 初1着（水神祭）までの走数: まだ勝っていない人を打ち切りとして含めた Kaplan–Meier の中央値と、ブートストラップの95%区間
 * - 走の番号の帯（1〜50・51〜100・101〜200・201〜400・401〜）ごとの1着・3連対・平均ST
 * - 同じ選手の中の伸び: 1〜50走目と101〜200走目（201〜400走目）の両方に40走以上ある人の、平均ST と3連対率の差の平均と95%区間
 * - 101走目以降の進入コースの割合
 * 定義
 * - 対象: racer_profiles.registration_period の数字が、最新の期−5 以上（今は134〜139期）
 * - 走: run_facts の finish_code があり、欠場（K0・K1）を除く走。並びは race_date・race_id
 * - 1着＝'01'、3連対＝'01'〜'03'。F・L・S・'00' は着外として分母に入れる
 * - ST: 0 より大きく 1 未満、F・L の走を除く
 *
 * 使い方: node --env-file=<claude_ro の接続を置いた env> scripts/analysis/rookie-stats/count-rookie-stats.mjs
 * 出力: data/analysis/rookie-stats/result.json
 * 検証: scripts/maintenance/verify-rookie-stats.js（純関数の振る舞い）
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkRoUrl, runReadOnlyQuery } from "../../lib/roQuery.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const OUTPUT_PATH = "data/analysis/rookie-stats/result.json";
export const PERIODS_BACK = 5;
export const BANDS = [
  { id: 1, label: "1-50", lo: 1, hi: 50 },
  { id: 2, label: "51-100", lo: 51, hi: 100 },
  { id: 3, label: "101-200", lo: 101, hi: 200 },
  { id: 4, label: "201-400", lo: 201, hi: 400 },
  { id: 5, label: "401-", lo: 401, hi: Infinity },
];
export const MIN_RUNS_IN_BAND = 40;

const RUNS_CTE = `with rp as (
  select racer_id, branch, nullif(regexp_replace(registration_period, '\\D', '', 'g'), '')::int pn from racer_profiles
), latest as (select max(pn) mx from rp),
runs as (
  select f.racer_id, rp.branch, rp.pn, f.course, f.start_timing, f.finish_code,
    row_number() over (partition by f.racer_id order by f.race_date, f.race_id) k
  from run_facts f join rp using (racer_id), latest
  where rp.pn >= latest.mx - ${PERIODS_BACK}
    and f.finish_code is not null and f.finish_code not in ('K0', 'K1')
)`;

const ST_OK = "start_timing > 0 and start_timing < 1 and finish_code not in ('F', 'L0', 'L1')";

export const SQL_RACERS = `${RUNS_CTE}
select racer_id, branch, pn, max(k)::int total, (min(k) filter (where finish_code = '01'))::int first_win
from runs group by 1, 2, 3`;

export const SQL_BANDS = `${RUNS_CTE}
select racer_id,
  case when k <= 50 then 1 when k <= 100 then 2 when k <= 200 then 3 when k <= 400 then 4 else 5 end::int band,
  count(*)::int runs, sum((finish_code = '01')::int)::int wins,
  sum((finish_code in ('01', '02', '03'))::int)::int top3,
  avg(start_timing) filter (where ${ST_OK})::float st, (count(*) filter (where ${ST_OK}))::int st_runs
from runs group by 1, 2`;

export const SQL_COURSES = `${RUNS_CTE}
select course::int course, count(*)::int runs from runs where k > 100 and course is not null group by 1 order by 1`;

/** 同じ種からいつも同じ列を返す乱数（mulberry32）。区間を再実行で同じにするため */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 初1着までの走数の Kaplan–Meier の中央値。まだ勝っていない人は total 走で打ち切り。
 * @param {{ total: number, firstWin: number | null }[]} racers
 * @returns {number | null} 生存が 0.5 以下になった最初の走の番号（届かなければ null）
 */
export function kmMedian(racers) {
  const events = racers.map((r) => (r.firstWin != null ? { t: r.firstWin, won: true } : { t: r.total, won: false }));
  const times = [...new Set(events.map((e) => e.t))].sort((x, y) => x - y);
  let atRisk = events.length;
  let survival = 1;
  for (const t of times) {
    const wins = events.filter((e) => e.t === t && e.won).length;
    const censored = events.filter((e) => e.t === t && !e.won).length;
    if (wins > 0) survival *= 1 - wins / atRisk;
    if (survival <= 0.5) return t;
    atRisk -= wins + censored;
  }
  return null;
}

/**
 * 初1着の累積の割合（1−生存）。t 走目までに初1着を挙げた人の割合を、打ち切りを含めて出す。
 * @returns {number} 0〜1
 */
export function kmCumulativeAt(racers, t) {
  const events = racers.map((r) => (r.firstWin != null ? { t: r.firstWin, won: true } : { t: r.total, won: false }));
  const times = [...new Set(events.map((e) => e.t))].filter((x) => x <= t).sort((x, y) => x - y);
  let atRisk = events.length;
  let survival = 1;
  for (const u of times) {
    const wins = events.filter((e) => e.t === u && e.won).length;
    const censored = events.filter((e) => e.t === u && !e.won).length;
    if (wins > 0) survival *= 1 - wins / atRisk;
    atRisk -= wins + censored;
  }
  return 1 - survival;
}

export const CUMULATIVE_AT = [50, 100, 200];

/** 選手を単位に引き直すブートストラップの 95% 区間（中央値が出なかった回は除く） */
export function bootstrapInterval(items, stat, { reps = 2000, seed = 1 } = {}) {
  const rand = seededRandom(seed);
  const values = [];
  for (let i = 0; i < reps; i++) {
    const sample = items.map(() => items[Math.floor(rand() * items.length)]);
    const v = stat(sample);
    if (v != null) values.push(v);
  }
  values.sort((x, y) => x - y);
  if (values.length === 0) return null;
  return [values[Math.floor(0.025 * values.length)], values[Math.floor(0.975 * values.length)]];
}

/** 平均と正規近似の 95% の半幅 */
export function meanWithHalfWidth(xs) {
  const n = xs.length;
  if (n < 2) throw new Error(`平均の区間には2人以上が要る（${n}人）`);
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1));
  return { n, mean, halfWidth: (1.96 * sd) / Math.sqrt(n) };
}

/**
 * 同じ選手の2つの帯の差（後−前）。両方に MIN_RUNS_IN_BAND 走以上ある人だけ。
 * @param {{ racerId: string, band: number, runs: number, top3: number, st: number | null }[]} rows
 */
export function withinRacerChange(rows, fromBand, toBand) {
  const byRacer = new Map();
  for (const r of rows) {
    if (!byRacer.has(r.racerId)) byRacer.set(r.racerId, new Map());
    byRacer.get(r.racerId).set(r.band, r);
  }
  const st = [];
  const top3 = [];
  for (const bands of byRacer.values()) {
    const a = bands.get(fromBand);
    const b = bands.get(toBand);
    if (!a || !b || a.runs < MIN_RUNS_IN_BAND || b.runs < MIN_RUNS_IN_BAND) continue;
    if (a.st == null || b.st == null) continue;
    st.push(b.st - a.st);
    top3.push(b.top3 / b.runs - a.top3 / a.runs);
  }
  return {
    racers: st.length,
    fasterRacers: st.filter((d) => d < 0).length,
    stDiff: meanWithHalfWidth(st),
    top3Diff: meanWithHalfWidth(top3),
  };
}

/** 帯ごとの合計（走で重みを付けた値。後ろの帯ほど走の多い人だけが残る点は result.json の注記に書く） */
export function bandTotals(rows) {
  return BANDS.map((b) => {
    const rs = rows.filter((r) => r.band === b.id);
    const runs = rs.reduce((s, r) => s + r.runs, 0);
    const stRuns = rs.reduce((s, r) => s + r.stRuns, 0);
    const stSum = rs.reduce((s, r) => s + (r.st ?? 0) * r.stRuns, 0);
    return {
      band: b.label,
      racers: new Set(rs.map((r) => r.racerId)).size,
      runs,
      wins: rs.reduce((s, r) => s + r.wins, 0),
      top3: rs.reduce((s, r) => s + r.top3, 0),
      avgSt: stRuns > 0 ? Math.round((stSum / stRuns) * 1000) / 1000 : null,
    };
  });
}

async function query(client, sql) {
  const res = await runReadOnlyQuery(client, sql, { limit: 5000 });
  if (res.truncated) throw new Error("行が上限の5000を超えた。集計を見直す");
  return res.rows;
}

async function main() {
  const pg = (await import("pg")).default;
  const client = new pg.Client({
    connectionString: checkRoUrl(process.env.SUPABASE_RO_DB_URL),
    ssl: { rejectUnauthorized: false },
    application_name: "rookie-stats",
  });
  await client.connect();
  try {
    const extended = { query: (text) => client.query({ text, queryMode: "extended" }) };
    const racers = (await query(extended, SQL_RACERS)).map((r) => ({
      racerId: String(r.racer_id),
      branch: r.branch == null ? null : String(r.branch),
      period: Number(r.pn),
      total: Number(r.total),
      firstWin: r.first_win == null ? null : Number(r.first_win),
    }));
    const bands = (await query(extended, SQL_BANDS)).map((r) => ({
      racerId: String(r.racer_id),
      band: Number(r.band),
      runs: Number(r.runs),
      wins: Number(r.wins),
      top3: Number(r.top3),
      st: r.st == null ? null : Number(r.st),
      stRuns: Number(r.st_runs),
    }));
    const courses = await query(extended, SQL_COURSES);
    const periods = racers.map((r) => r.period);
    const courseTotal = courses.reduce((s, r) => s + Number(r.runs), 0);
    const result = {
      generated_at: new Date().toISOString(),
      definition: {
        periods: [Math.min(...periods), Math.max(...periods)],
        runs: "run_facts の finish_code があり欠場（K0・K1）を除く走。1着＝01、3連対＝01〜03、F・L・S・00 は着外",
        st: "0〜1秒で F・L の走を除く",
        within: `同じ選手の2つの帯の両方に ${MIN_RUNS_IN_BAND} 走以上ある人の差（後−前）の平均と正規近似の95%半幅`,
        caveat: "帯の合計は走で重みを付けた値。後ろの帯ほど早くデビューし走の多い人だけが残る（伸びは within で見る）。個人の値は出さない",
      },
      racers: racers.length,
      first_win: {
        won: racers.filter((r) => r.firstWin != null).length,
        km_median_run: kmMedian(racers),
        km_median_ci95: bootstrapInterval(racers, kmMedian),
        km_cumulative: CUMULATIVE_AT.map((t) => ({ run: t, share: Math.round(kmCumulativeAt(racers, t) * 1000) / 1000 })),
        fukuoka: (() => {
          // 福岡支部（SNS の最初の領域）。全国との差は言えない（区間が重なる）ので、比べずに値だけ残す
          const fk = racers.filter((r) => r.branch === "福岡");
          return { racers: fk.length, won: fk.filter((r) => r.firstWin != null).length, km_median_run: kmMedian(fk), km_median_ci95: bootstrapInterval(fk, kmMedian) };
        })(),
      },
      bands: bandTotals(bands),
      within: {
        "1-50_to_101-200": withinRacerChange(bands, 1, 3),
        "1-50_to_201-400": withinRacerChange(bands, 1, 4),
      },
      courses_after_100: {
        total_runs: courseTotal,
        by_course: courses.map((r) => ({ course: Number(r.course), runs: Number(r.runs) })),
      },
    };
    const out = path.join(ROOT, OUTPUT_PATH);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
    console.log(`rookie-stats: ${OUTPUT_PATH} に書いた（${racers.length}人）`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`rookie-stats: ${e.message}`);
    process.exit(1);
  });
}
