/**
 * 支部ごとの新人の水神祭（デビューから100走目までの初1着）の割合を数える（X の題材、オーナー 2026-12-07、data-scientist 審査済み）。
 * 本番 DB は読み取り専用ロール claude_ro だけで読む（ADR-0096、scripts/lib/roQuery.js）。書き込みはしない。個人の値は出さない。
 *
 * 定義
 * - 対象: 124〜136期。人と期は登録番号の範囲で決める（racer_profiles の期ごとの最小の番号から [その期の最小, 次の期の最小−1]）。
 *   名簿に無い引退した人も番号で拾う。最初の走の月から期を推すと、休みから戻ったベテランやデビューの遅れた人が混ざるため使わない
 * - 走: run_facts の finish_code があり、欠場（K0・K1）を除く走。並びは race_date・race_id。1着＝'01'
 * - 分け方: 達成＝100走目までに1着／未達＝100走に届いて1着なし、または100走の前に最後の走が RETIRED_BEFORE より前（辞めた扱い）／
 *   除外＝100走に届かずまだ走っている
 * - 支部: racer_period_stats のいちばん古い期の branch（デビュー時の支部）。無ければ racer_profiles.branch で補い、補った数を出す
 * - 区間は Wilson の95%。支部の差は、支部の名前を同じ期の中だけで入れ替える並べ替え検定（カイ二乗、種を固定）
 *
 * 使い方: node --env-file=<claude_ro の接続を置いた env> scripts/analysis/rookie-branch-first-win/count-rookie-branch-first-win.mjs
 * 出力: data/analysis/rookie-branch-first-win/result.json
 * 検証: 同じ名の verify（純関数の振る舞い）
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkRoUrl, runReadOnlyQuery } from "../../lib/roQuery.js";
import { kmMedian, seededRandom } from "../rookie-stats/count-rookie-stats.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const OUTPUT_PATH = "data/analysis/rookie-branch-first-win/result.json";
export const PERIODS = [124, 136];
export const RUN_LINES = [100, 150];
export const RETIRED_BEFORE = "2026-06-01";
export const MIN_RACERS = 15;
export const PERMUTATIONS = 10000;

export const SQL_BOUNDS = `select nullif(regexp_replace(registration_period, '\\D', '', 'g'), '')::int pn, min(racer_id::int) lo, max(racer_id::int) max_id
from racer_profiles group by 1 having nullif(regexp_replace(registration_period, '\\D', '', 'g'), '')::int between ${PERIODS[0]} and ${PERIODS[1] + 1}
order by 1`;

/** 期ごとの最小の番号から [lo, hi] を作る。期が1つでも欠ければ止める（番号の範囲が隣の期に食い込むため） */
export function periodRanges(bounds) {
  const byPn = new Map(bounds.map((b) => [Number(b.pn), Number(b.lo)]));
  const out = [];
  for (let pn = PERIODS[0]; pn <= PERIODS[1]; pn++) {
    const lo = byPn.get(pn);
    const next = byPn.get(pn + 1);
    if (lo == null || next == null) throw new Error(`${pn}期か${pn + 1}期の名簿が無い。番号の範囲を作れない`);
    const maxId = Number(bounds.find((b) => Number(b.pn) === pn).max_id ?? lo);
    if (maxId >= next) throw new Error(`${pn}期の名簿の最大 ${maxId} が ${pn + 1}期の最小 ${next} 以上。番号の範囲が重なる`);
    out.push({ pn, lo, hi: next - 1 });
  }
  return out;
}

export const sqlRacers = (lo, hi) => `with runs as (
  select racer_id, race_date, finish_code, row_number() over (partition by racer_id order by race_date, race_id) k
  from run_facts where finish_code is not null and finish_code not in ('K0', 'K1') and racer_id between ${lo} and ${hi}
), db as (
  select distinct on (racer_id) racer_id, branch from racer_period_stats
  where racer_id between ${lo} and ${hi} and branch is not null order by racer_id, period_year, period_no
)
select r.racer_id, to_char(min(r.race_date), 'YYYY-MM') debut_month,
  (select count(*) from racer_period_stats s where s.racer_id = r.racer_id and s.starts > 0 and s.calc_to < min(r.race_date))::int prior_periods,
  max(r.k)::int total, (min(r.k) filter (where r.finish_code = '01'))::int first_win, max(r.race_date)::text last_run,
  db.branch debut_branch, rp.branch profile_branch
from runs r left join db using (racer_id) left join racer_profiles rp on rp.racer_id::text = r.racer_id::text
group by r.racer_id, db.branch, rp.branch`;

/** 期の登録の月（偶数の期は5月、奇数の期は11月。124期＝2019-05） */
export function registrationMonth(pn) {
  const year = 2019 + Math.floor((pn - 124) / 2);
  return `${year}-${(pn - 124) % 2 === 0 ? "05" : "11"}`;
}

const nextMonth = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 1)).toISOString().slice(0, 7);

/**
 * 番号の範囲の確かめ（毎回）。止める: 範囲の前に出走のある人（ベテランの混入）・名簿に無い人のデビューの月が登録の月かその翌月でない。
 * 出すだけ: 名簿にある人の月のずれ（デビューの遅れ。番号の方を正とする）
 */
export function checkCohort(racers) {
  const late = (r) => ![registrationMonth(r.pn), nextMonth(registrationMonth(r.pn))].includes(r.debutMonth);
  const veterans = racers.filter((r) => r.priorPeriods > 0);
  const badUnlisted = racers.filter((r) => !r.inProfiles && late(r));
  if (veterans.length || badUnlisted.length)
    throw new Error(`番号の範囲が崩れた: 前に出走のある人 ${veterans.length}・名簿に無く月の合わない人 ${badUnlisted.length}`);
  return {
    unlisted: racers.filter((r) => !r.inProfiles).length,
    late_debut: racers.filter((r) => r.inProfiles && late(r)).map((r) => ({ pn: r.pn, debut_month: r.debutMonth })),
  };
}

/** @returns {"achieved" | "missed" | "retired" | "excluded"} */
export function classify({ total, firstWin, lastRun }, line, retiredBefore = RETIRED_BEFORE) {
  if (firstWin != null && firstWin <= line) return "achieved";
  if (total >= line) return "missed";
  if (lastRun < retiredBefore) return "retired";
  return "excluded";
}

/** Wilson の95%区間 */
export function wilson(k, n, z = 1.96) {
  if (n === 0) return null;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

/** 支部×達成のカイ二乗（期待が0の支部は無い前提。全体の率が0か1なら0） */
export function chiSquare(items) {
  const n = items.length;
  const k = items.filter((x) => x.hit).length;
  if (k === 0 || k === n) return 0;
  const groups = new Map();
  for (const x of items) {
    const g = groups.get(x.group) ?? { n: 0, k: 0 };
    g.n += 1;
    g.k += x.hit ? 1 : 0;
    groups.set(x.group, g);
  }
  const p = k / n;
  let s = 0;
  for (const g of groups.values()) {
    const e1 = g.n * p;
    const e0 = g.n * (1 - p);
    s += (g.k - e1) ** 2 / e1 + (g.n - g.k - e0) ** 2 / e0;
  }
  return s;
}

/** 支部の名前を同じ期（strata）の中だけで入れ替えた並べ替え検定の p 値（(超えた数+1)/(回数+1)） */
export function permutationTest(items, { reps = PERMUTATIONS, seed = 1 } = {}) {
  const observed = chiSquare(items);
  const rand = seededRandom(seed);
  const strata = new Map();
  items.forEach((x, i) => strata.set(x.stratum, [...(strata.get(x.stratum) ?? []), i]));
  let atLeast = 0;
  for (let r = 0; r < reps; r++) {
    const groups = items.map((x) => x.group);
    for (const idx of strata.values()) {
      const g = idx.map((i) => groups[i]);
      for (let i = g.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [g[i], g[j]] = [g[j], g[i]];
      }
      idx.forEach((i, t) => (groups[i] = g[t]));
    }
    if (chiSquare(items.map((x, i) => ({ ...x, group: groups[i] }))) >= observed - 1e-12) atLeast += 1;
  }
  return { chiSquare: observed, p: (atLeast + 1) / (reps + 1), reps, seed };
}

/** 1つの線（100走・150走）での支部ごとの表と検定 */
export function summarize(racers, line) {
  const used = racers.map((r) => ({ ...r, cls: classify(r, line) })).filter((r) => r.cls !== "excluded");
  const hit = (r) => r.cls === "achieved";
  const round = (x) => Math.round(x * 1000) / 1000;
  const row = (rs) => {
    const k = rs.filter(hit).length;
    const ci = wilson(k, rs.length);
    return { n: rs.length, achieved: k, rate: rs.length ? round(k / rs.length) : null, ci95: ci && ci.map(round) };
  };
  const byBranch = new Map();
  for (const r of used) byBranch.set(r.branch, [...(byBranch.get(r.branch) ?? []), r]);
  const branches = [...byBranch]
    .map(([branch, rs]) => ({ branch, ...row(rs), others: row(used.filter((r) => r.branch !== branch)), ranked: rs.length >= MIN_RACERS }))
    .sort((a, b) => b.n - a.n || a.branch.localeCompare(b.branch, "ja"));
  const testItems = used.filter((r) => r.branch !== "不明").map((r) => ({ group: r.branch, stratum: r.pn, hit: hit(r) }));
  return {
    line,
    counts: Object.fromEntries(["achieved", "missed", "retired", "excluded"].map((c) => [c, racers.filter((r) => classify(r, line) === c).length])),
    national: row(used),
    branches,
    test_all_branches: { branches: new Set(testItems.map((x) => x.group)).size, ...permutationTest(testItems) },
  };
}

/** 2段の字下げ。1行に収まる（240字まで）物は1行に書く（支部の表を1支部1行で読めるように） */
export function compactJson(value, indent = "") {
  const flat = JSON.stringify(value);
  if (value === null || typeof value !== "object" || flat.length + indent.length <= 240) return flat;
  const inner = `${indent}  `;
  const items = Array.isArray(value)
    ? value.map((v) => `${inner}${compactJson(v, inner)}`)
    : Object.entries(value).map(([k, v]) => `${inner}${JSON.stringify(k)}: ${compactJson(v, inner)}`);
  return Array.isArray(value) ? `[\n${items.join(",\n")}\n${indent}]` : `{\n${items.join(",\n")}\n${indent}}`;
}

/**
 * 支部ごとの初1着までの走数（オーナーの案 2026-12-07）。平均・中央値・最小・最大は挙げた人だけ。
 * まだの人を抜くと遅い人が抜けて短く出るので、まだの人数と、まだの人を打ち切りとして含めた KM 中央値を並べる（比べるのは km_median）
 */
export function runsToWin(racers, retiredBefore = RETIRED_BEFORE) {
  const row = (rs) => {
    const won = rs.filter((r) => r.firstWin != null).map((r) => r.firstWin).sort((a, b) => a - b);
    const not = rs.filter((r) => r.firstWin == null);
    const n = won.length;
    return {
      n: rs.length, won: n, not_yet: not.length, not_yet_retired: not.filter((r) => r.lastRun < retiredBefore).length,
      mean: n ? Math.round((won.reduce((a, b) => a + b, 0) / n) * 10) / 10 : null,
      median: n ? (n % 2 ? won[(n - 1) / 2] : (won[n / 2 - 1] + won[n / 2]) / 2) : null,
      min: n ? won[0] : null, max: n ? won[n - 1] : null, km_median: kmMedian(rs),
    };
  };
  const by = new Map();
  for (const r of racers) by.set(r.branch, [...(by.get(r.branch) ?? []), r]);
  return { national: row(racers), branches: [...by].map(([branch, rs]) => ({ branch, ...row(rs) })).sort((a, b) => b.n - a.n || a.branch.localeCompare(b.branch, "ja")) };
}

async function main() {
  const pg = (await import("pg")).default;
  const client = new pg.Client({
    connectionString: checkRoUrl(process.env.SUPABASE_RO_DB_URL),
    ssl: { rejectUnauthorized: false },
    application_name: "rookie-branch-first-win",
  });
  await client.connect();
  try {
    const q = async (sql) => {
      const res = await runReadOnlyQuery({ query: (text) => client.query({ text, queryMode: "extended" }) }, sql, { limit: 5000 });
      if (res.truncated) throw new Error("行が上限の5000を超えた。集計を見直す");
      return res.rows;
    };
    const ranges = periodRanges(await q(SQL_BOUNDS));
    const lo = ranges[0].lo;
    const hi = ranges.at(-1).hi;
    const pnOf = (id) => ranges.find((r) => id >= r.lo && id <= r.hi).pn;
    const rows = await q(sqlRacers(lo, hi));
    const racers = rows.map((r) => ({
      pn: pnOf(Number(r.racer_id)),
      total: Number(r.total),
      firstWin: r.first_win == null ? null : Number(r.first_win),
      lastRun: r.last_run,
      debutMonth: r.debut_month,
      priorPeriods: Number(r.prior_periods),
      branch: r.debut_branch ?? r.profile_branch ?? "不明",
      fallback: r.debut_branch == null,
      inProfiles: r.profile_branch != null,
    }));
    const result = {
      generated_at: new Date().toISOString(),
      definition: {
        periods: PERIODS,
        racer_ids: [lo, hi],
        cohort: "登録番号の範囲（racer_profiles の期ごとの最小の番号から）。名簿に無い引退した人も含む",
        runs: "run_facts の finish_code があり欠場（K0・K1）を除く走。1着＝01",
        classes: `達成＝線までに1着／未達＝線に届いて1着なし、または線の前に最後の走が ${RETIRED_BEFORE} より前／除外＝線に届かずまだ走っている`,
        branch: "racer_period_stats のいちばん古い期の branch（デビュー時の支部）",
        runs_note: "走の番号は run_facts で数えた走。公式の出走数とは1期あたり数走ずれる行がある",
        ranked: `${MIN_RACERS}人以上の支部だけを順位として見せる（目安で根拠なし）。検定は全支部（人数で選んでから検定しない）`,
        test: `支部の名前を同じ期の中だけで入れ替える並べ替え検定（カイ二乗、${PERMUTATIONS}回、種1）。力は弱く、有意でなければ『この人数では見分けられない』と書く`,
        others: "1つの支部を名指しで比べるときは others（その支部を除いた値）と比べる。national は全員",
        caveat: "個人の値は出さない。検定が有意でなければ『最も早い』と言わない。上位と下位だけを抜き出して見せない",
      },
      racers: racers.length,
      per_period: ranges.map((r) => ({ ...r, racers: racers.filter((x) => x.pn === r.pn).length, unlisted: racers.filter((x) => x.pn === r.pn && !x.inProfiles).length })),
      cohort_check: checkCohort(racers),
      branch_fallback: racers.filter((r) => r.fallback).length,
      lines: RUN_LINES.map((line) => summarize(racers, line)),
      runs_to_win: runsToWin(racers),
    };
    const out = path.join(ROOT, OUTPUT_PATH);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${compactJson(result)}\n`);
    console.log(`rookie-branch-first-win: ${OUTPUT_PATH} に書いた（${racers.length}人）`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`rookie-branch-first-win: ${e.message}`);
    process.exit(1);
  });
}
