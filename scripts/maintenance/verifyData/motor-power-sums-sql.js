/**
 * 機力指数の材料の RPC get_motor_power_sums（データのキャッシュ 段3）の verify（verify-motor-power-sums-rpc.js）の部品。verify ではない。
 * SQL の本文を読むだけ（popularity-finish-distribution-sql.js と同じ形）。
 * マイグレーション docs/db-migration/221_motor_power_sums.sql（全文）を読む（案 db-draft.md から写した物）。
 */
import { readFile } from "node:fs/promises";

export const MOTOR_POWER_SUMS_SQL = await readFile(
  new URL("../../../docs/db-migration/221_motor_power_sums.sql", import.meta.url),
  "utf8",
);
