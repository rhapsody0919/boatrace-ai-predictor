/**
 * マイグレーション 212・213（過去データの facts の表、race_facts・run_facts・get_racer_runs ほか）の verify
 * （verify-race-facts-migration.js・verify-facts-racer-guc.js）の部品。verify ではない。ファイルの本文を読むだけ
 * （racer-boat-return-baseline-sql.js と同じ形）。
 */
import { readFileSync, readdirSync } from "node:fs";

const MIGRATION_DIR = new URL("../../../docs/db-migration/", import.meta.url);

/** マイグレーション 212 の本文 */
export const RACE_FACTS_MIGRATION_SQL = readFileSync(
  new URL("../../../docs/db-migration/212_race_facts.sql", import.meta.url),
  "utf8",
);

/** マイグレーション 213（同じレースの6艇の選手と着の並び）の本文。212 の後に流す */
export const RACE_FACTS_SAME_RACE_SQL = readFileSync(
  new URL("../../../docs/db-migration/213_race_facts_same_race_boats.sql", import.meta.url),
  "utf8",
);

/** マイグレーション 215（field_gender の列と語彙の CHECK を NOT VALID で足す、J1b の M1）の本文。213 の後に流す */
export const RACE_FACTS_FIELD_GENDER_SQL = readFileSync(
  new URL("../../../docs/db-migration/215_race_facts_field_gender.sql", import.meta.url),
  "utf8",
);

/** マイグレーション 217（215 の CHECK 3本の VALIDATE、J1b の M2）の本文。215 の後に流す */
export const RACE_FACTS_FIELD_GENDER_VALIDATE_SQL = readFileSync(
  new URL("../../../docs/db-migration/217_race_facts_field_gender_validate.sql", import.meta.url),
  "utf8",
);

/** マイグレーション 222（race_facts に返還艇の枠番 refund_boats を足す、レーン F）の本文。215 の後に流す */
export const RACE_FACTS_REFUND_BOATS_SQL = readFileSync(
  new URL("../../../docs/db-migration/222_race_facts_refund_boats.sql", import.meta.url),
  "utf8",
);

/** マイグレーション 223（race_facts に公式の大会の格 official_grade を足す、レーン F）の本文。222 の後に流す */
export const RACE_FACTS_OFFICIAL_GRADE_SQL = readFileSync(
  new URL("../../../docs/db-migration/223_race_facts_official_grade.sql", import.meta.url),
  "utf8",
);

/** 全てのマイグレーションの [ファイル名, 本文]（名前の順） */
export function readAllMigrations() {
  return readdirSync(MIGRATION_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => [f, readFileSync(new URL(f, MIGRATION_DIR), "utf8")]);
}

/** schema-snapshot.json の関数の一覧 */
export function readSnapshotFunctions() {
  const text = readFileSync(
    new URL("../../../docs/reference/schema-snapshot.json", import.meta.url),
    "utf8",
  );
  return JSON.parse(text).functions ?? [];
}
