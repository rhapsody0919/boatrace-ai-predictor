// スリット×コースの表の12通りの答えの表（slit_course_board_cache）のマイグレーションが、226 の上に superuser でない役で2回当てられ、匿名の get_slit_course_board が集計せずに作り直した答えを返し、匿名は集計の入口（compute）を呼べず答えの表に書けないことを守る（docs/design/wt-all-venues-board/db-draft.md §7）
//   - db-apply の検査（inspectMigration）で拒否が無い。226 の後に2回当てて落ちない（冪等）。当てた直後に12行ある
//   - 作り直しの後、get の戻りが compute の戻りと12通りとも同じ（数え方は 226 の本体のまま）
//   - 答えの表が空なら get は 226 の「まだ数えていない」の形（forms []）を返し、日ごとの表にデータがあっても集計しない
//   - anon・authenticated は get を呼べ、答えの表を読めるが、compute は permission denied、答えの表への INSERT・UPDATE も permission denied
//   - p_class・p_days の不正は get でも例外
//   - 書き手（refreshSlitCourseBoard を差し替えなし）が 244 の表へ12行を書き切り、2回目は0行、データが動けば書き直す（無い列を読むと落ちる）
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { refreshSlitCourseBoard } from "../lib/slitCourseBoardRefresh.js";
import { SLIT_COURSE_DAILY_MIGRATION_SQL as SQL_226 } from "./verifyData/slit-course-daily-migration-file.js";
import { SLIT_BOARD_CACHE_MIGRATION_SQL as SQL_CACHE } from "./verifyData/slit-course-board-cache-migration-file.js";

const ROLE_LINES = [
  "CREATE ROLE anon",
  "CREATE ROLE authenticated",
  "CREATE ROLE service_role BYPASSRLS",
  "CREATE ROLE owner_mig NOSUPERUSER",
  "GRANT CREATE, USAGE ON SCHEMA public TO owner_mig",
  "GRANT anon, authenticated, service_role TO owner_mig",
  "GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role",
  "ALTER DEFAULT PRIVILEGES FOR ROLE owner_mig IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
];
const asOwner = (db, sql) => db.exec(["BEGIN", "SET LOCAL ROLE owner_mig", sql, "COMMIT"].join(";\n"));
const COURSES = [1, 2, 3, 4, 5, 6];
const DAILY_COLS = [
  "race_date", "boat1_class", "form", "races",
  ...COURSES.map((c) => `first_c${c}`),
  ...COURSES.map((c) => `top2_c${c}`),
  ...COURSES.map((c) => `top3_c${c}`),
];
/** 1行を足す。first・top2・top3 は同じ6コースの配列 */
const putDaily = (db, d, cls, form, races, first) =>
  db.query(
    `INSERT INTO slit_course_daily(${DAILY_COLS.join(",")}) VALUES (${DAILY_COLS.map((_, i) => `$${i + 1}`).join(",")})`,
    [d, cls, form, races, ...first, ...first, ...first],
  );
const putDay = (db, d, venue, n) =>
  db.query(
    "INSERT INTO slit_course_days(race_date, venue_code, races_total, races_judged, excluded, rule_version, computed_at) VALUES ($1,$2,$3,$3,'{}'::jsonb,1,now())",
    [d, venue, n],
  );
/** 日ごとの表に、90日の窓の内と外・級の違う行を置く（印の races_judged は all 行の和と合わせる） */
const seed = async (db) => {
  await putDay(db, "2026-12-01", 1, 6);
  await putDaily(db, "2026-12-01", "A1", "all", 4, [3, 1, 0, 0, 0, 0]);
  await putDaily(db, "2026-12-01", "B2", "all", 2, [0, 1, 1, 0, 0, 0]);
  await putDaily(db, "2026-12-01", "A1", "kado", 1, [0, 0, 0, 1, 0, 0]);
  await putDay(db, "2025-06-01", 2, 3);
  await putDaily(db, "2025-06-01", "A2", "all", 3, [2, 0, 1, 0, 0, 0]);
};
const CLASSES = ["all", "A1", "A2", "B"];
const DAYS = [90, 365, null];
const call = async (db, fn, cls, days) => (await db.query(`SELECT public.${fn}($1, $2) AS b`, [cls, days])).rows[0].b;
/** 書き手と同じ作り直し（service_role が compute を12回呼んで書く） */
const refresh = async (db) => {
  await db.exec("SET ROLE service_role");
  for (const c of CLASSES)
    for (const d of DAYS) {
      const b = await call(db, "compute_slit_course_board", c, d);
      await db.query(
        `INSERT INTO slit_course_board_cache(board_class, period, payload, source_to, refreshed_at)
         VALUES ($1, $2, $3, ($3::jsonb->>'window_to')::date, now())
         ON CONFLICT (board_class, period) DO UPDATE
           SET payload = excluded.payload, source_to = excluded.source_to, refreshed_at = excluded.refreshed_at`,
        [c, d === null ? "all" : String(d), b],
      );
    }
  await db.exec("RESET ROLE");
};
const boot = async ({ data = false } = {}) => {
  const db = new PGlite();
  await db.exec(ROLE_LINES.join("; "));
  await asOwner(db, SQL_226);
  if (data) await seed(db);
  await asOwner(db, SQL_CACHE);
  return db;
};
const outcome = (p) => p.then(() => "ok", (e) => String(e.message));

test("db-apply の検査で拒否が無く、226 の後に2回当てて落ちず、当てた直後に12行ある", async () => {
  assert.deepEqual(inspectMigration(SQL_CACHE).rejections, []);
  const db = await boot({ data: true });
  await asOwner(db, SQL_CACHE);
  const n = (await db.query("SELECT count(*)::int AS n FROM slit_course_board_cache")).rows[0].n;
  assert.equal(n, 12);
  const rls = (await db.query("SELECT relrowsecurity FROM pg_class WHERE relname = 'slit_course_board_cache'")).rows[0];
  assert.equal(rls.relrowsecurity, true);
});

test("作り直しの後、get は compute と12通りとも同じ答えを返す", async () => {
  const db = await boot();
  await seed(db);
  await refresh(db);
  for (const c of CLASSES)
    for (const d of DAYS) {
      const got = await call(db, "get_slit_course_board", c, d);
      const want = await call(db, "compute_slit_course_board", c, d);
      assert.deepEqual(got, want, `${c}・${d}`);
    }
  const allTime = await call(db, "get_slit_course_board", "all", null);
  assert.equal(allTime.forms.find((f) => f.form === "all").races, 9, "4＋2＋3");
  assert.equal(allTime.window_from, "2025-06-01");
  const b90 = await call(db, "get_slit_course_board", "B", 90);
  assert.deepEqual(b90.forms.find((f) => f.form === "all").first, [0, 1, 1, 0, 0, 0], "B級は B2 だけ、窓の外の A2 は入らない");
});

test("答えの表が空なら、日ごとの表にデータがあっても集計せず「まだ数えていない」の形を返す", async () => {
  const db = await boot({ data: true });
  await db.exec("TRUNCATE slit_course_board_cache");
  const b = await call(db, "get_slit_course_board", "all", null);
  assert.deepEqual(b.forms, []);
  assert.equal(b.window_to, null);
  assert.equal(b.days_counted, 0);
});

test("anon・authenticated は get を呼べ答えを読めるが、compute と答えの表への書き込みは拒まれる", async () => {
  const db = await boot({ data: true });
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    const got = await outcome(call(db, "get_slit_course_board", "all", 90));
    const sel = await outcome(db.query("SELECT count(*) FROM slit_course_board_cache"));
    const comp = await outcome(call(db, "compute_slit_course_board", "all", 90));
    const ins = await outcome(db.query("INSERT INTO slit_course_board_cache VALUES ('A1', '90', '{}'::jsonb, NULL, now())"));
    const upd = await outcome(db.query("UPDATE slit_course_board_cache SET payload = '{}'::jsonb"));
    await db.exec("RESET ROLE");
    assert.equal(got, "ok", `${role} の get`);
    assert.equal(sel, "ok", `${role} の SELECT`);
    assert.match(comp, /permission denied/, `${role} の compute`);
    assert.match(ins, /permission denied/, `${role} の INSERT`);
    assert.match(upd, /permission denied/, `${role} の UPDATE`);
  }
});

test("get の不正な引数は例外", async () => {
  const db = await boot();
  assert.match(await outcome(call(db, "get_slit_course_board", "B1", 90)), /p_class/);
  assert.match(await outcome(call(db, "get_slit_course_board", "all", 30)), /p_days/);
});

/** PGlite に繋ぐ supabase-js の代わり（書き手が使う形だけ）。無い列は本番と同じく error を返し、値は PostgREST と同じ JSON の形 */
const pgClient = (db) => {
  const reply = (p) => p.then((data) => ({ data, error: null }), (e) => ({ data: null, error: { message: e.message, code: e.code } }));
  return {
    rpc: (fn, { p_class, p_days }) => reply(call(db, fn, p_class, p_days)),
    from: (table) => ({
      select: (cols) => ({
        in: (col, ids) =>
          reply(
            db
              .query(`SELECT to_jsonb(x) AS r FROM (SELECT ${cols} FROM public.${table} WHERE ${col} = ANY($1)) x`, [ids])
              .then((res) => res.rows.map((row) => row.r)),
          ),
      }),
      upsert: (rows, { onConflict }) => {
        const cols = Object.keys(rows[0]);
        return reply(
          db.query(
            `INSERT INTO public.${table}(${cols}) SELECT ${cols} FROM jsonb_populate_recordset(NULL::public.${table}, $1::jsonb)
             ON CONFLICT (${onConflict}) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`)}`,
            [JSON.stringify(rows)],
          ),
        );
      },
    }),
  };
};

test("書き手が 244 の表へ書き切る（差し替えなし）。変わらなければ0行、日ごとの表が動けば書き直す", async () => {
  const db = await boot({ data: true });
  await db.exec("TRUNCATE slit_course_board_cache; SET ROLE service_role");
  const run = () => refreshSlitCourseBoard({ client: pgClient(db), dryRun: false });
  const first = await run();
  assert.deepEqual([first.written, first.sourceTo], [12, "2026-12-01"]);
  assert.equal((await run()).written, 0, "refreshed_at だけの違いは書かない");
  await putDay(db, "2026-12-02", 1, 1);
  await putDaily(db, "2026-12-02", "A1", "all", 1, [1, 0, 0, 0, 0, 0]);
  assert.equal((await run()).written, 12);
  const got = await call(db, "get_slit_course_board", "all", null);
  assert.equal(got.window_to, "2026-12-02");
  assert.equal(got.forms.find((f) => f.form === "all").races, 10);
});
