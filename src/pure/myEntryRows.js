/**
 * /my のレースボードの部品「出走表」で、ユーザーが選んだ行（オーナー 2026-12-15「出走表はmyの中でも何を入れるかを
 * カスタマイズできれば良い」、案は「推奨どおりで良い」）。
 *
 * 保存は indicatorLayout の item に `indicators`（行の key の配列）を持たせる（indicator-parts plan.md §4 の形。
 * キー boatai-user:layout:myRace）。`indicators` が無い＝既定＝レース詳細のデータ出走表と同じ全部の行。
 * 選んだ行は /my だけに効き、レース詳細の出走表には効かせない（オーナー 2026-12-15）。
 *
 * - 行の key はデータ出走表（buildBasicIndicatorRows）の row.key。表の順はデータ出走表の順のまま（並べ替えは無い）
 * - 知らない key（新しい版で足した行・改名した行）は保存に残し、描く時だけ外す（古い版で選んでも新しい行の選びを消さない）
 * - 知っている行が1つも残らない選び方はさせない（"last"）。保存が壊れて0行になったら全部の行を描く
 */
import { pruneItems } from "./indicatorLayout.js";

export const ENTRY_TABLE_CARD = "myRace.entryTable";

/** 板のまとまりと行（データ出走表の row.key）。決まり手型の2行への入れ替え（m2-rest）が入ったら technique を替える */
export const ENTRY_ROW_GROUPS = Object.freeze([
  Object.freeze({ id: "racer", rows: Object.freeze(["winRate", "localWinRate", "twoRate", "form"]) }),
  Object.freeze({ id: "motor", rows: Object.freeze(["motor"]) }),
  Object.freeze({ id: "start", rows: Object.freeze(["avgSt", "avgSt30", "st"]) }),
  Object.freeze({ id: "course", rows: Object.freeze(["expectedCourseWinRate", "technique"]) }),
  Object.freeze({ id: "meet", rows: Object.freeze(["prevResult", "todayWeight", "returnRate"]) }),
]);

export const ENTRY_ROW_KEYS = Object.freeze(ENTRY_ROW_GROUPS.flatMap((g) => g.rows));
const KNOWN = new Set(ENTRY_ROW_KEYS);

/** 保存の中の生の行の key（文字列だけ）。indicators が無い・配列でなければ null（＝既定） */
function rawRows(item) {
  if (!item || !Array.isArray(item.indicators)) return null;
  return item.indicators.filter((k) => typeof k === "string");
}

/** 選んだ知っている行の key の集合。既定・知っている行が1つも無ければ null（＝全部の行） */
export function selectedRowKeys(item) {
  const raw = rawRows(item);
  if (raw === null) return null;
  const known = raw.filter((k) => KNOWN.has(k));
  return known.length === 0 ? null : new Set(known);
}

/** 描く行: 表の行（row.key を持つ）を、表の順のまま選んだ物に絞る。選びが無いか0行になるなら全部 */
export function visibleEntryRows(rows, item) {
  const keys = selectedRowKeys(item);
  if (keys === null) return rows;
  const picked = rows.filter((row) => keys.has(row.key));
  return picked.length === 0 ? rows : picked;
}

/** 出走表の部品の添え字（生の items の中）。無ければ -1 */
const entryIndex = (items) => items.findIndex((it) => it.card === ENTRY_TABLE_CARD);

/**
 * 行を出す・隠す → { items, result }。result: "changed"・"last"（最後の1行は隠せない）・"unknown"（知らない key）・
 * "missing"（出走表の部品が並びに無い）。items が null（保存が無い）なら既定の並びの上で探す
 */
export function setEntryRow(items, key, on, catalog, today) {
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  if (!KNOWN.has(key)) return { items: base, result: "unknown" };
  const at = entryIndex(base);
  if (at < 0) return { items: base, result: "missing" };
  const current = rawRows(base[at]) ?? ENTRY_ROW_KEYS.slice();
  const without = current.filter((k) => k !== key);
  const next = on ? [...without, key] : without;
  if (!next.some((k) => KNOWN.has(k))) return { items: base, result: "last" };
  const updated = base.slice();
  updated[at] = { ...base[at], indicators: next };
  return { items: updated, result: "changed" };
}

/** 全部の行に戻す（indicators を消す）→ { items, result: "reset"|"missing" } */
export function resetEntryRows(items, catalog, today) {
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  const at = entryIndex(base);
  if (at < 0) return { items: base, result: "missing" };
  const { indicators: _dropped, ...rest } = base[at];
  const updated = base.slice();
  updated[at] = rest;
  return { items: updated, result: "reset" };
}
