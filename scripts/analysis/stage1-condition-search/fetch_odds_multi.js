// 市場のずれの研究①②の材料を本番から読む: race_odds の6時点（-60〜0）の単勝・複勝・3連単・3連複・拡連複と、race_payouts の払戻。
// 本番は claude_ro の ro-query.js だけで読む（1回1文・30秒・5000行）。新しい取得（公式から）はしない。
//   node --env-file=<.env.local の場所> scripts/analysis/stage1-condition-search/fetch_odds_multi.js odds|payouts FROM TO
// 行は repo に入れず OUT_DIR/odds-multi/ に1日1ファイルで置く（既にあれば読まない）
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { chunks } from "./fetch.js";

const OUT_DIR = `${process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/stage1/cond`}/odds-multi`;

function query(text) {
  const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 30 });
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた: ${text.slice(0, 120)}`);
  return rows;
}

const place = [1, 2, 3, 4, 5, 6].map((k) => `o.odds_place_${k}_low AS pl${k}, o.odds_place_${k}_high AS ph${k}`).join(", ");
const win = [1, 2, 3, 4, 5, 6].map((k) => `o.odds_win_${k} AS w${k}`).join(", ");
const sqls = {
  odds: (d) => `SELECT o.race_id, o.window_min AS wm, o.captured_at::text AS at, ${win}, ${place},
  o.trifecta_all AS t, o.trio_all AS r, o.wide_all AS x
FROM race_odds o WHERE o.window_min IS NOT NULL AND o.race_id >= '${d}' AND o.race_id < '${d}~'`,
  final: (d) => `SELECT race_id, captured_at::text AS at, trifecta_all AS t, trio_all AS r, wide_all AS x, place_all AS pa
FROM race_odds_final WHERE race_id >= '${d}' AND race_id < '${d}~'`,
  // 2連単・2連複は −5 の時点だけ（ずれの較正表の用）
  ex: (d) => `SELECT DISTINCT ON (race_id) race_id, exacta_all AS e, quinella_all AS q FROM race_odds
WHERE window_min = -5 AND race_id >= '${d}' AND race_id < '${d}~' ORDER BY race_id, captured_at DESC`,
  // 2026-04〜09-15 は window_min が NULL。締切（race_facts）の 2.5〜7 分前で 4.4 分前（−5 の実際の位置）に最も近い時点の単勝と、結果の単勝の払戻
  winearly: (d) => `SELECT DISTINCT ON (o.race_id) o.race_id, f.race_date::text AS d, f.venue_code AS v,
  round((extract(epoch FROM ((f.race_date + f.deadline_time)::timestamp AT TIME ZONE 'Asia/Tokyo' - o.captured_at)) / 60)::numeric, 2) AS mb,
  ${win}, f.finish_order AS fo, f.payout_win AS pw, f.refund_boats AS rf, f.dead_heat AS dh
FROM race_odds o JOIN race_facts f USING (race_id)
WHERE o.window_min IS NULL AND o.odds_win_1 IS NOT NULL AND f.has_result AND o.race_id >= '${d}' AND o.race_id < '${d}~'
  AND extract(epoch FROM ((f.race_date + f.deadline_time)::timestamp AT TIME ZONE 'Asia/Tokyo' - o.captured_at)) BETWEEN 150 AND 420
ORDER BY o.race_id, abs(extract(epoch FROM ((f.race_date + f.deadline_time)::timestamp AT TIME ZONE 'Asia/Tokyo' - o.captured_at)) - 264)`,
  payouts: (d) => `SELECT race_id, bet_type AS bt, combination AS c, payout AS p, payout_status AS s
FROM race_payouts WHERE race_id >= '${d}' AND race_id < '${d}~'`,
};

function main() {
  const [what, from, to] = process.argv.slice(2);
  const sql = sqls[what];
  if (!sql || !from || !to) throw new Error("odds|payouts FROM TO を指定する");
  mkdirSync(OUT_DIR, { recursive: true });
  for (const [d] of chunks(from, to, 1)) {
    const path = `${OUT_DIR}/${what}-${d}.json`;
    if (existsSync(path)) continue;
    const rows = query(sql(d));
    writeFileSync(path, JSON.stringify(rows));
    console.error(`${what} ${d} ${rows.length}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
