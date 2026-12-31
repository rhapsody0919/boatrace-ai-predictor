#!/usr/bin/env node
/**
 * 龍神ヒントの集計の元を、公式の成績の取り込み（本番の DB）から月ごとに書き出す。読み取り専用ロール claude_ro だけを使う。
 *
 *   node --env-file=$HOME/.config/ryujin/private/ro-db.env scripts/analysis/race-hint/export.mjs <置き場> <終わりの日 YYYY-MM-DD>
 *
 * 置き場はリポジトリの外。1か月＝1問い合わせ（並べない）。取得済みの月は飛ばすが、終わりの日の月とその前の月は必ず取り直す
 * （途中まで取った月が残らないように。進入コースは翌日に入る走があるので、終わりの日の2日後より後に回す）。
 * 1行の形は rows.mjs の頭。この SQL は本番ではまだ一度も実行していない（列の名と行の形は verify-race-hint-export.js が PGlite で見る）
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** この日より前は過去の取り込み（kb_archive_*）、この日からは本体の表 */
const MAIN_FROM = "2025-12-03";
const FIRST_MONTH = "2019-04";
const nextMonth = (m) => {
  const [y, n] = m.split("-").map(Number);
  return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, "0")}`;
};
const nextDay = (d) =>
  new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
const min = (a, b) => (a < b ? a : b);
const max = (a, b) => (a > b ? a : b);

const boat = (cols) =>
  `string_agg(concat_ws(':',${cols}),',' order by boat_number) bs`;
const line = (wd, ws, kim) =>
  `select string_agg(concat_ws('|',b.race_id,b.bs,coalesce(${wd}::text,''),coalesce(${ws}::text,''),coalesce(${kim},'')),';' order by b.race_id) t`;

const oldSql = (from, end) =>
  `with b as (select race_id, ${boat("boat_number,coalesce(racer_id,0),coalesce(class,''),coalesce(course,0),coalesce(finish_rank,0),coalesce(start_timing::text,''),case when is_flying or is_late_start then 1 else 0 end,coalesce(motor_2rate::text,'')")} from kb_archive_boats where race_id>='${from}' and race_id<'${end}' group by 1) ${line("r.wind_direction", "r.wind_speed", "r.technique")} from b join kb_archive_races r using(race_id)`;

const mainSql = (from, end) =>
  `with b as (select f.race_id, ${boat("f.boat_number,coalesce(f.racer_id,0),coalesce(f.racer_class,''),coalesce(f.course,0),coalesce(f.finish_rank,0),coalesce(f.start_timing::text,''),case when f.is_flying or f.is_late_start then 1 else 0 end,coalesce(e.motor_2rate::text,'')").replace("order by boat_number", "order by f.boat_number")} from run_facts f left join race_entries e on e.race_id=f.race_id and e.boat_number=f.boat_number where f.race_id>='${from}' and f.race_id<'${end}' group by 1) ${line("c.wind_direction", "c.wind_speed", "r.winning_technique")} from b left join race_conditions c using(race_id) left join race_results r using(race_id)`;

// 本番の DB を続けて叩かない（失敗の後は間を置き、月と月の間も数秒空ける）
const sleep = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const query = (sql) => {
  for (let i = 1; ; i++) {
    try {
      const out = execFileSync(
        process.execPath,
        ["scripts/db/ro-query.js", "--json", sql],
        { encoding: "utf8", maxBuffer: 1 << 27 },
      );
      return JSON.parse(out).rows[0]?.t ?? "";
    } catch (e) {
      if (i >= 5) throw new Error(`書き出しに5回失敗: ${e.message}`);
      sleep(5000 * i);
    }
  }
};

/** 1か月の問い合わせ。境の日をまたぐ月は、過去の取り込みと本体の2本になる */
export const monthSqls = (from, end) => [
  ...(from < MAIN_FROM ? [oldSql(from, min(end, MAIN_FROM))] : []),
  ...(end > MAIN_FROM ? [mainSql(max(from, MAIN_FROM), end)] : []),
];

// 置き場への読み書き。途中で止まっても欠けた月のファイルを残さないよう、別名に書いてから移す
const disk = {
  prepare: (dir) => mkdirSync(dir, { recursive: true }),
  exists: existsSync,
  write: (file, text) => {
    writeFileSync(`${file}.tmp`, text);
    renameSync(`${file}.tmp`, file);
  },
};

export function exportRaces({ dir, to, run = query, wait = sleep, io = disk }) {
  if (!dir || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? "")) {
    throw new Error("使い方: export.mjs <置き場> <終わりの日 YYYY-MM-DD>");
  }
  io.prepare(dir);
  const last = to.slice(0, 7);
  for (let m = FIRST_MONTH; m <= last; m = nextMonth(m)) {
    const file = `${dir}/${m}.txt`;
    const redo = nextMonth(m) >= last;
    if (io.exists(file) && !redo) continue;
    const end = min(`${nextMonth(m)}-01`, nextDay(to));
    const parts = monthSqls(`${m}-01`, end).map((sql) => run(sql));
    const rows = parts.join(";").split(";").filter(Boolean);
    if (rows.length === 0) throw new Error(`${m}: 0レース。書き出しを止める`);
    io.write(file, `${rows.join("\n")}\n`);
    console.log(`${m} ${rows.length}レース`);
    wait(3000);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [dir, to] = process.argv.slice(2);
  exportRaces({ dir, to });
}
