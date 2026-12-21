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
import { getIndicator } from "./indicatorRegistry.js";

export const ENTRY_TABLE_CARD = "myRace.entryTable";

/** 板のまとまりと行（データ出走表の row.key）。決まり手型は1コースの逃げ率・2コースの逃がし率の1行（nigeNigashi、オーナー 2026-12-15）に替わった */
export const ENTRY_ROW_GROUPS = Object.freeze([
  // 単勝回収率は選手の枠別・180日の値（今節・当日ではない。ファン評価 12/19 P2）
  Object.freeze({ id: "racer", rows: Object.freeze(["winRate", "localWinRate", "twoRate", "form", "returnRate"]) }),
  Object.freeze({ id: "motor", rows: Object.freeze(["motor"]) }),
  Object.freeze({ id: "start", rows: Object.freeze(["avgSt", "avgSt30", "st"]) }),
  Object.freeze({ id: "course", rows: Object.freeze(["expectedCourseWinRate", "nigeNigashi"]) }),
  Object.freeze({ id: "meet", rows: Object.freeze(["prevResult", "todayWeight"]) }),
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

/**
 * 1〜3位の色（オーナー 2026-12-15「良い数字(1-3位)には色をつけたほうが良い」。/my の出走表だけ）を付ける行と、
 * 向き・桁を引く登録簿の id（作り手が向きを決めない）。逃げ率・逃がし率（艇ごとに違う率）・想定コース1着率（1号艇の言い換え、
 * M 規則2）・当日体重・今節の前走（良し悪しが無い）は色を付けない
 */
const RANKED_ROWS = Object.freeze({
  winRate: "racer.winRate.official",
  localWinRate: "racer.localWinRate.official",
  twoRate: "racer.twoRate.official",
  motor: "motor.twoRate.last90d",
  form: "racer.form.winRateDelta90d",
  avgSt: "racer.avgSt.official",
  avgSt30: "racer.avgSt.last30",
  st: "racer.exStGap.past",
  returnRate: "racer.winReturnRate.waku180d",
});

// 走数（値の n）がこれより少ない値は順位に入れない（案 §8。/my の率の決まり 11/24 の線で、順位を外す線としての根拠は無い。目安）。
// 走数を持つ行は今は回収率だけ（1レースの大穴で大きく動き、9走の 117% が「良い数字」に塗られた。ファン評価 12/19 P1）
const MIN_RANK_RUNS = 30;

/**
 * 行の 1〜3位 → Map<艇番, 1|2|3>。表示の桁で比べ、同じ値は同じ順位（競技の順位 1・1・3）、3位までは全部。
 * 値の無い艇・比べから外す艇（hidden。自社の名前の行で公式の値に落ちたモーター）・走数が30走未満の値は順位に入れない。
 * 取得中の行・色を付けない行・差の無い行（値が1つ以下か全部同じ）は空
 */
export function entryRowRanks(row) {
  const def = getIndicator(RANKED_ROWS[row?.key]);
  if (!def || row.loading || !(row.values instanceof Map)) return new Map();
  const { direction, digits } = def.compare;
  const values = [...row.values]
    .filter(([, v]) => typeof v?.value === "number" && Number.isFinite(v.value) && !v.hidden && !(row.mixed && v.source !== "own") && !(typeof v.n === "number" && v.n < MIN_RANK_RUNS))
    .map(([boat, v]) => ({ boat, value: Number(v.value.toFixed(digits)) }));
  if (new Set(values.map((c) => c.value)).size < 2) return new Map();
  const better = (a, b) => (direction === "min" ? a < b : a > b);
  return new Map(
    values
      .map((c) => [c.boat, 1 + values.filter((o) => better(o.value, c.value)).length])
      .filter(([, rank]) => rank <= 3),
  );
}
