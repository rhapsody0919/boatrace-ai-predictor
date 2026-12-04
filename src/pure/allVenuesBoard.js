/**
 * 全国・全場の表（/winning-technique のタブ、候補④。docs/design/wt-all-venues-board/spec.md）の集計。
 * 全会場の outcome_distribution（出目）と venue_technique_period_stats（決まり手、90日）の行から、
 * 会場の行と全国の行を作る。DB に触れない純関数。
 *
 * 書き手はどちらも会場ごとに「消してから入れ直す」ので、書き直しの最中は会場の行が欠ける・合計が合わない。
 * 90日に開催の無い会場の出目は古い行が残る。黙って全国に混ぜないよう、会場ごとに状態を付けて全国から外す
 *   ok: 使う／mismatch: 件数の和が total_races と合わない（書き直しの途中）／stale: 出目が最新の日より前で止まっている
 */
import { judgeRateVsBaseline, Z_LINE_VENUES } from "./compareBaseline.js";

const VENUE_CODES = Array.from({ length: 24 }, (_, i) => i + 1);
const TOP_COMBO = "1-2-3";
// 会場の差を言えるのは逃げ・まくり・まくり差しまで（stat-findings.md 89・91 行）。差し・抜きは印を付けない
const MARKED_TECHNIQUES = ["逃げ", "まくり", "まくり差し"];

const comboOf = (r) => `${r.first_boat}-${r.second_boat}-${r.third_boat}`;
const dayOf = (ts) => (typeof ts === "string" ? ts.slice(0, 10) : null);
const pct = (count, total) => (total > 0 ? (count / total) * 100 : null);

function groupByVenue(rows) {
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.venue_code)) by.set(r.venue_code, []);
    by.get(r.venue_code).push(r);
  }
  return by;
}

// 組の件数の多い順、同数は組の昇順。1-2-3 を除いた上位 k
function topOthers(counts, k) {
  return [...counts.entries()]
    .filter(([combo]) => combo !== TOP_COMBO)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, k)
    .map(([combo, count]) => ({ combo, count }));
}

function outcomeVenue(venueCode, rows, latestDay) {
  if (!rows || rows.length === 0) return { venueCode, status: "missing" };
  const total = rows[0].total_races;
  const counts = new Map(rows.map((r) => [comboOf(r), r.count_90days]));
  const sum = rows.reduce((s, r) => s + r.count_90days, 0);
  const lastDay = rows.map((r) => dayOf(r.last_updated)).sort().at(-1);
  const status = sum !== total ? "mismatch" : lastDay < latestDay ? "stale" : "ok";
  const top = topOthers(counts, 2).map((c) => ({ ...c, rate: pct(c.count, total) }));
  return {
    venueCode,
    status,
    n: total,
    lastDay,
    rate123: pct(counts.get(TOP_COMBO) ?? 0, total),
    others: top.length === 2 ? top : null,
    counts,
  };
}

/**
 * @param {Array<{venue_code: number, first_boat: number, second_boat: number, third_boat: number,
 *   count_90days: number, total_races: number, last_updated: string}>} rows outcome_distribution の全行
 * @returns {{venues: Array<object>, national: {n: number, rate123: number|null, others: Array<object>|null, venueCount: number}, latestDay: string|null}}
 *   venues は場コードの順の24行。national は status=ok の会場だけの合計（会場ごとの total_races を1回ずつ足す）
 */
export function buildOutcomeBoard(rows) {
  const by = groupByVenue(rows);
  const latestDay = rows.map((r) => dayOf(r.last_updated)).sort().at(-1) ?? null;
  const venues = VENUE_CODES.map((v) => outcomeVenue(v, by.get(v), latestDay));
  const used = venues.filter((v) => v.status === "ok");
  const n = used.reduce((s, v) => s + v.n, 0);
  const counts = new Map();
  for (const v of used) for (const [c, k] of v.counts) counts.set(c, (counts.get(c) ?? 0) + k);
  const others = topOthers(counts, 2).map((c) => ({ ...c, rate: pct(c.count, n) }));
  return {
    venues: venues.map(({ counts: _c, ...v }) => v),
    national: {
      n,
      rate123: pct(counts.get(TOP_COMBO) ?? 0, n),
      others: others.length === 2 ? others : null,
      venueCount: used.length,
    },
    latestDay,
  };
}

function techniqueVenue(venueCode, rows, order) {
  if (!rows || rows.length === 0) return { venueCode, status: "missing" };
  const total = rows[0].total_races;
  const counts = Object.fromEntries(order.map((t) => [t, 0]));
  for (const r of rows) counts[r.winning_technique] = r.race_count;
  const sum = rows.reduce((s, r) => s + r.race_count, 0);
  return { venueCode, status: sum === total ? "ok" : "mismatch", n: total, counts, periodTo: rows[0].period_to };
}

// 会場の率を「その会場を除く全国」と比べ、24会場の同時比較の線（会場ページの要約と同じ判定）で印を付ける
function markOf(technique, v, nat) {
  if (!MARKED_TECHNIQUES.includes(technique)) return null;
  const restN = nat.n - v.n;
  const restCount = nat.counts[technique] - v.counts[technique];
  const judged = judgeRateVsBaseline({
    rate: pct(v.counts[technique], v.n),
    baseline: pct(restCount, restN),
    n: v.n,
    // 30件未満は灰の字で、印を付けない（number-wording.md 8行）
    minN: 30,
    zLine: Z_LINE_VENUES,
  });
  return judged && (judged.dir === "high" || judged.dir === "low") ? judged : null;
}

/**
 * @param {Array<{venue_code: number, winning_technique: string, race_count: number, total_races: number, period_to: string}>} rows
 *   venue_technique_period_stats の period_days=90 の全行
 * @param {string[]} order 決まり手の列の順（src/utils/techniqueColors.js の OFFICIAL_TECHNIQUE_ORDER を渡す）
 * @returns {{venues: Array<object>, national: {n: number, counts: object, rates: object, venueCount: number}}}
 *   会場の行の cells は order の順に {technique, count, rate, mark}。行の無い決まり手は0。mark は全国と違う所だけ
 */
export function buildTechniqueBoard(rows, order) {
  const by = groupByVenue(rows);
  const raw = VENUE_CODES.map((v) => techniqueVenue(v, by.get(v), order));
  const used = raw.filter((v) => v.status === "ok");
  const counts = Object.fromEntries(order.map((t) => [t, used.reduce((s, v) => s + v.counts[t], 0)]));
  const national = { n: used.reduce((s, v) => s + v.n, 0), counts, venueCount: used.length };
  national.rates = Object.fromEntries(order.map((t) => [t, pct(counts[t], national.n)]));
  const venues = raw.map((v) =>
    v.status !== "ok"
      ? v
      : {
          ...v,
          cells: order.map((t) => ({
            technique: t,
            count: v.counts[t],
            rate: pct(v.counts[t], v.n),
            mark: markOf(t, v, national),
          })),
        },
  );
  return { venues, national };
}
