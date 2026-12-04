#!/usr/bin/env node
/**
 * 得点率一覧に表が複数ある節（グランプリ）で、表ごとの行（表の名・順つき、同じ選手が2つの表に出ても両方）を racer_series_points_by_table へ別の文で書くこと。表が無い DB では書かずに飛ばし、表が1枚の節では書かないこと。
 * 材料は公式の住之江 GP hd=20251220 から重なる選手の行だけを残した HTML（scripts/lib/__fixtures__/pointRank/grandprix-three-tables.html）。
 * 取得の parseTablesByLabel・行の組み立て buildByTableRows・書き手 writeByTableRows を呼び、手元の PGlite で 225 と同じキーの表へ upsert する（本番 DB・ネット不要）。
 */
import fs from "node:fs";
import * as cheerio from "cheerio";
import { PGlite } from "@electric-sql/pglite";
import { parseTablesByLabel } from "../lib/pointRankFetch.js";
import { buildByTableRows, writeByTableRows } from "../lib/pointRankRun.js";

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

const html = fs.readFileSync(new URL("../lib/__fixtures__/pointRank/grandprix-three-tables.html", import.meta.url), "utf8");
const tables = parseTablesByLabel(cheerio.load(html));
check("3枚の表を、ページの上からの順と見出しの名で返す", tables?.length === 3 && tables.map((t) => t.tableOrder).join(",") === "1,2,3" && tables[0].tableLabel.endsWith("トライアル２nd") && tables[1].tableLabel.endsWith("トライアル１st") && tables[2].tableLabel === "シリーズ戦", JSON.stringify(tables?.map((t) => [t.tableOrder, t.tableLabel, t.rows.length])));
check("表ごとの行は、その表の行だけ（2nd 3人・1st 4人・シリーズ戦 3人）", tables.map((t) => t.rows.length).join(",") === "3,4,3", JSON.stringify(tables.map((t) => t.rows.map((r) => r.racerId))));
check("表が1枚のページは null（新しい表には書かない）", parseTablesByLabel(cheerio.load('<div class="table1"><table><tr><th>得点率</th></tr></table></div>')) === null);

const rows = buildByTableRows(tables, { venueCode: 12, meetStartDate: "2025-12-16", raceGrade: "SG" });
const sekiRows = rows.filter((r) => r.racer_id === 4851);
check("同じ選手が2つの表に出たら両方の行（関 4851 は 2nd と 1st）", sekiRows.map((r) => `${r.table_order}:${r.score_rate}`).join(",") === "1:7.67,2:12.5", JSON.stringify(sekiRows));
// 1行の全部の欄（公式の表の値をそのまま運ぶ。名前の空白は全角のまま）
const sekiSecond = {
  venue_code: 12, meet_start_date: "2025-12-16", racer_id: 4851, race_grade: "SG", player_name: "関\u3000\u3000\u3000浩哉", grade: "A1",
  rank: 2, score_rate: 7.67, placements: "３\u3000１\u3000２\u3000６\u3000１", total_points: 23, penalty_points: 0, remarks: null,
  next_race_1: null, next_race_2: null, next_series_day: null,
  table_label: "第４０回グランプリ／グランプリシリーズ\u3000トライアル２nd", table_order: 1,
};
check("2nd の関の行は全部の欄が公式の表の値", JSON.stringify(sekiRows[0]) === JSON.stringify(sekiSecond), JSON.stringify(sekiRows[0]));
check("buildByTableRows は表が無ければ空", JSON.stringify(buildByTableRows(null, {})) === "[]" && JSON.stringify(buildByTableRows(undefined, {})) === "[]");
check("行に table_label・table_order・会場・節の初日が付く", rows.length === 10 && rows.every((r) => r.table_label && r.table_order && r.venue_code === 12 && r.meet_start_date === "2025-12-16"));

// 225 と同じキー（PK venue_code, meet_start_date, table_label, racer_id）の表へ、書き手を通して1文で書く。キーは 225 の写し
const db = new PGlite();
await db.exec(`CREATE TABLE racer_series_points_by_table (
  venue_code SMALLINT NOT NULL, meet_start_date DATE NOT NULL, table_label TEXT NOT NULL, table_order SMALLINT NOT NULL,
  racer_id INTEGER NOT NULL, race_grade VARCHAR(10), player_name VARCHAR(50), grade VARCHAR(5), rank SMALLINT,
  score_rate NUMERIC(4,2), placements TEXT, total_points SMALLINT, penalty_points SMALLINT, remarks VARCHAR(30),
  next_race_1 SMALLINT, next_race_2 SMALLINT, next_series_day SMALLINT, scraped_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (venue_code, meet_start_date, table_label, racer_id))`);
// supabase-js の from().upsert() の形だけを PGlite へつなぐ（INSERT … ON CONFLICT … DO UPDATE を1文で）
const pgliteClient = {
  from: (table) => ({
    upsert: async (list, { onConflict }) => {
      const cols = Object.keys(list[0]);
      const values = list.map((_, i) => `(${cols.map((__, j) => `$${i * cols.length + j + 1}`).join(",")})`).join(",");
      const sets = cols.map((c) => `${c} = EXCLUDED.${c}`).join(",");
      try {
        await db.query(`INSERT INTO ${table} (${cols.join(",")}) VALUES ${values} ON CONFLICT (${onConflict}) DO UPDATE SET ${sets}`, list.flatMap((r) => cols.map((c) => r[c])));
        return { error: null };
      } catch (e) {
        return { error: { code: e.code, message: e.message } };
      }
    },
  }),
};
const first = await writeByTableRows(pgliteClient, rows, "2025-12-16T13:00:00Z");
const again = await writeByTableRows(pgliteClient, rows, "2025-12-16T13:30:00Z");
const { rows: count } = await db.query("SELECT count(*)::int AS n FROM racer_series_points_by_table");
check("1文の upsert が通り、表ごとの行が全部書ける。2回流しても二重にならない", first.error === null && first.written === 10 && again.error === null && count[0].n === 10, JSON.stringify({ first, again, count }));

const missing = await writeByTableRows({ from: () => ({ upsert: async () => ({ error: { code: "PGRST205", message: "Could not find the table 'public.racer_series_points_by_table' in the schema cache" } }) }) }, rows, "2025-12-16T13:00:00Z");
check("表が無い DB（225 の適用前）では書かずに tableMissing（失敗にしない）", missing.tableMissing === true && missing.error === null, JSON.stringify(missing));
const other = await writeByTableRows({ from: () => ({ upsert: async () => ({ error: { code: "23505", message: "duplicate" } }) }) }, rows, "2025-12-16T13:00:00Z");
check("ほかの失敗は error で返す（呼び手が failures に足す）", other.error?.includes("racer_series_points_by_table") === true && other.tableMissing === false, JSON.stringify(other));
check("行が0なら何もしない", JSON.stringify(await writeByTableRows(pgliteClient, [], "x")) === JSON.stringify({ written: 0, tableMissing: false, error: null }));

if (ng.length > 0) {
  console.error(`verify-point-rank-by-table: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-point-rank-by-table: OK");
