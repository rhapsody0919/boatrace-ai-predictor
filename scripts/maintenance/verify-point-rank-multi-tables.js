#!/usr/bin/env node
/**
 * 得点率一覧（pointrank）の1ページに表が複数ある節（グランプリ＝トライアル２nd・１st・シリーズ戦）で、同じ選手の行を1つに絞り（シリーズ戦でない表を先に、次にページの上の表）、racer_series_points の1回の upsert に同じキーが入らないこと。
 * 材料は公式の住之江 GP hd=20251220 から重なる選手の行だけを残した HTML（scripts/lib/__fixtures__/pointRank/grandprix-three-tables.html）。
 * 解析（parsePointRankTable）と行の組み立て（buildSeriesPointRows）を通し、手元の PGlite で racer_series_points と同じキーの表へ1文で upsert する（本番 DB・ネット不要）。
 * 表は docs/db-migration/064 を読まず、キー（UNIQUE (venue_code, meet_start_date, racer_id)）と使う列だけをここに写す（見るのは解析と組み立ての振る舞い。移行の文は見ない）。
 */
import fs from "node:fs";
import * as cheerio from "cheerio";
import { PGlite } from "@electric-sql/pglite";
import { parsePointRankTable } from "../lib/pointRankParser.js";
import { buildSeriesPointRows } from "../lib/pointRankJobParts.js";

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

const html = fs.readFileSync(new URL("../lib/__fixtures__/pointRank/grandprix-three-tables.html", import.meta.url), "utf8");
const $ = cheerio.load(html);
// 材料の形: 3表とも th は同じで、重なる選手がいる（材料が崩れたら試験の前提が無い）
const perTable = $("table").toArray().map((t) => $(t).find("tr.is-p10-0").toArray().map((tr) => Number($(tr).find("td").eq(1).text().trim())));
const allIds = perTable.flat();
check("材料は表が3枚で、表をまたいで重なる選手がいる", perTable.length === 3 && allIds.length > new Set(allIds).size, JSON.stringify(perTable));

const rows = parsePointRankTable($);
const ids = rows.map((r) => r.racerId);
const byId = new Map(rows.map((r) => [r.racerId, r]));
check("同じ選手は1行だけ（表をまたいでも重ならない）", ids.length === new Set(ids).size && new Set(ids).size === new Set(allIds).size, JSON.stringify(ids));
check("2nd と 1st に出る選手は 2nd の行（関 4851 は 7.67・2位）", byId.get(4851)?.scoreRate === 7.67 && byId.get(4851)?.rank === 2, JSON.stringify(byId.get(4851)));
check("1st とシリーズ戦に出る選手は 1st の行（4586 は 1st の6位・10.00）", byId.get(4586)?.rank === 6 && byId.get(4586)?.scoreRate === 10, JSON.stringify(byId.get(4586)));
check("シリーズ戦だけの選手はシリーズ戦の行（4238）", byId.has(4238));

// racer_series_points と同じキーで、1文の upsert が通ること（直す前は同じキーが2つ入り 21000 で落ちた）。キーは 064 の UNIQUE の写し
const db = new PGlite();
await db.exec(`CREATE TABLE racer_series_points (
  venue_code SMALLINT NOT NULL, meet_start_date DATE NOT NULL, racer_id INTEGER NOT NULL,
  rank SMALLINT, score_rate NUMERIC(4, 2),
  UNIQUE (venue_code, meet_start_date, racer_id))`);
const out = buildSeriesPointRows(rows, { venueCode: 12, meetStartDate: "2025-12-16", raceGrade: "SG" });
const cols = ["venue_code", "meet_start_date", "racer_id", "rank", "score_rate"];
const values = out.map((_, i) => `(${cols.map((__, j) => `$${i * cols.length + j + 1}`).join(",")})`).join(",");
let error = null;
try {
  await db.query(
    `INSERT INTO racer_series_points (${cols.join(",")}) VALUES ${values} ON CONFLICT (venue_code, meet_start_date, racer_id) DO UPDATE SET rank = EXCLUDED.rank, score_rate = EXCLUDED.score_rate`,
    out.flatMap((r) => cols.map((c) => r[c])),
  );
} catch (e) {
  error = `${e.code} ${e.message}`;
}
const { rows: written } = await db.query("SELECT count(*)::int AS n FROM racer_series_points");
check("同じキーの表へ1文の upsert が通り、選手の数だけ書ける", error === null && written[0].n === new Set(allIds).size, error ?? JSON.stringify(written));

if (ng.length > 0) {
  console.error(`verify-point-rank-multi-tables: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-point-rank-multi-tables: OK");
