/**
 * 機力指数の材料の RPC get_motor_power_sums（データのキャッシュ 段3）の verify（verify-motor-power-sums-rpc.js）の部品。verify ではない。
 * SQL の本文を読むだけ（popularity-finish-distribution-sql.js と同じ形）。
 * 今はマイグレーションの前なので、案（docs/design/motor-power-index-rpc/db-draft.md）の最初の ```sql の区切りを読む。
 * マイグレーションが docs/db-migration/ に入ったら、読む先をその番号のファイル（全文）に1行で替える。
 */
import { readFile } from "node:fs/promises";

const draft = await readFile(
  new URL("../../../docs/design/motor-power-index-rpc/db-draft.md", import.meta.url),
  "utf8",
);
const block = draft.match(/```sql\n([\s\S]*?)\n```/);
if (!block) throw new Error("db-draft.md に ```sql の区切りが無い");

export const MOTOR_POWER_SUMS_SQL = block[1];
