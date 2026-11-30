// マイグレーション 215 が race_facts の field_gender と語彙の CHECK 3本を NOT VALID で足し、同じファイルで VALIDATE しない（全行を読む錠を持たない）こと
/**
 * docs/design/data-gaps/db-draft.md §1（J1b の M1）。CHECK の語彙が書き手・本番の値と同じこと、列は NULL を許し既定値が無いこと
 * （表を書き換えない）、冪等（IF NOT EXISTS・DROP IF EXISTS）であることを、SQL の本文で見る。本番の DB には触らない。
 */
import assert from "node:assert/strict";
import {
  RACE_FACTS_FIELD_GENDER_SQL as sql,
  RACE_FACTS_FIELD_GENDER_VALIDATE_SQL as validateSql,
} from "./verifyData/race-facts-migration-files.js";

const body = sql
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("--"))
  .join("\n");

assert.match(body, /ADD COLUMN IF NOT EXISTS field_gender text;/, "field_gender を text で足す");
assert.doesNotMatch(body, /field_gender text[^;]*(DEFAULT|NOT NULL)/i, "既定値・NOT NULL を付けない（表を書き換えない）");
assert.doesNotMatch(body, /VALIDATE CONSTRAINT/i, "VALIDATE は 216 で別に流す");

const checks = {
  race_facts_field_gender_check: ["female", "male", "mixed"],
  race_facts_wind_sector_check: ["tail_strong", "tail", "calm_cross", "head", "head_strong"],
  race_facts_tide_phase_check: ["rising", "falling", "high", "low", "none"],
};
for (const [name, words] of Object.entries(checks)) {
  assert.match(body, new RegExp(`DROP CONSTRAINT IF EXISTS ${name};`), `${name} を先に DROP（冪等）`);
  const m = body.match(new RegExp(`ADD CONSTRAINT ${name}\\s+CHECK \\(([^;]+)\\) NOT VALID;`));
  assert.ok(m, `${name} を NOT VALID で足す`);
  const got = [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
  assert.deepEqual(got, words, `${name} の語彙`);
  assert.match(m[1], /IS NULL OR/, `${name} は NULL を許す`);
}
assert.match(body, /SET LOCAL lock_timeout = '10s';/, "錠の待ちを10秒で切る");
const vbody = validateSql
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("--"))
  .join("\n");
const validated = [...vbody.matchAll(/VALIDATE CONSTRAINT ([a-z_]+);/g)].map((x) => x[1]);
assert.deepEqual(validated, Object.keys(checks), "217 は 215 の CHECK 3本を同じ順で VALIDATE する");
assert.doesNotMatch(vbody, /ADD CONSTRAINT|ADD COLUMN|DROP /i, "217 は VALIDATE だけ（錠の重い文を持たない）");
console.log("OK: 217 は 3本を VALIDATE だけする");
console.log("OK: 215 は field_gender と語彙の CHECK 3本を NOT VALID で足し、VALIDATE を含まない");
