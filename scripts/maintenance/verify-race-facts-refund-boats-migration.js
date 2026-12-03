// race_facts に返還艇の枠番 refund_boats を足すマイグレーション 222 が、既存の facts の表に重ねて流せて、型と NULL の扱いが案どおりであることを守る
// PGlite に 212・213・215・217 を流した後に 222 を2回流し、列が smallint[]・NULL 可・既定値なしであること、
// db-apply の検査（inspectMigration）を拒否なし・ファイル自身のトランザクションで通ることを確かめる。外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import {
  RACE_FACTS_MIGRATION_SQL,
  RACE_FACTS_SAME_RACE_SQL,
  RACE_FACTS_FIELD_GENDER_SQL,
  RACE_FACTS_FIELD_GENDER_VALIDATE_SQL,
  RACE_FACTS_REFUND_BOATS_SQL,
} from "./verifyData/race-facts-migration-files.js";
import { inspectMigration } from "../lib/dbApplySql.js";

const db = new PGlite();
const wrap = (sql) => (/^\s*BEGIN;/m.test(sql) ? sql : `BEGIN;${sql}COMMIT;`);

before(async () => {
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  for (const sql of [
    RACE_FACTS_MIGRATION_SQL,
    RACE_FACTS_SAME_RACE_SQL,
    RACE_FACTS_FIELD_GENDER_SQL,
    RACE_FACTS_FIELD_GENDER_VALIDATE_SQL,
  ]) {
    await db.exec(wrap(sql));
  }
  await db.exec(RACE_FACTS_REFUND_BOATS_SQL);
  await db.exec(RACE_FACTS_REFUND_BOATS_SQL);
});

test("222 は2回流しても落ちず、列は smallint[]・NULL 可・既定値なし", async () => {
  const { rows } = await db.query(
    `SELECT format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null, a.atthasdef AS has_default
       FROM pg_attribute a
      WHERE a.attrelid = 'public.race_facts'::regclass AND a.attname = 'refund_boats' AND NOT a.attisdropped`,
  );
  assert.deepEqual(rows, [{ type: "smallint[]", not_null: false, has_default: false }]);
});

test("db-apply の検査を拒否なし・ファイル自身の BEGIN〜COMMIT で通る", () => {
  const inspection = inspectMigration(RACE_FACTS_REFUND_BOATS_SQL);
  assert.deepEqual(inspection.rejections, []);
  assert.equal(inspection.mode, "file-transaction");
});
