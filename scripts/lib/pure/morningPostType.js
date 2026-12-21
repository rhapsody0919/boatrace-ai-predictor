/**
 * 毎朝の /today の X 投稿の型の選び方（docs/design/morning-post-rebuild/spec.md「型の選び方」、純関数）。
 * 1 崩れやすさの1位／2 昨日の答え合わせ／3 今日走る新人／4 大きなレース。上から最初に当たった物:
 *   型4（SG・G1・G2・G3 の優勝戦）→ 型1（1位にアラート、昨日が型1 でない）→ 型2・型3（直近7日の最後の2/3 の逆。昨日と同じ型は選ばない）→ 受け皿（0本にしない）
 */
import { isAfter, rookiesShown, topCaution } from "./morningMaterial.js";

/** 型4 にする節の種類（race_series.kind、並びが優先の順）。SG・G1・G2・G3（オーナー 12/21 D72）。races.race_grade は QC シリーズが G1 で入るので使わない */
export const MORNING_FINAL_KINDS = Object.freeze(["sg", "g1", "g2", "g3"]);
/** 型2・型3 の前回を遡る日数 */
export const MORNING_HISTORY_DAYS = 7;

/** YYYY-MM-DD の n 日前 */
export function daysBefore(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

/** 型4 に載せる優勝戦（締切が送る時刻より後。SG＞G1＞G2＞G3、同格は締切が遅い方）。無ければ null */
export function bigFinal(material) {
  const rank = (kind) => MORNING_FINAL_KINDS.indexOf(kind);
  return (
    material.finals
      .filter((f) => rank(f.kind) >= 0 && isAfter(f.start, material.sendAt))
      .sort((a, b) => rank(a.kind) - rank(b.kind) || b.start.localeCompare(a.start))[0] ?? null
  );
}

/** 昨日の材料で型2 を出せるか（結果がそろい、昨日のアラートが1件以上） */
export const canAnswer = (material) => Boolean(material.yesterday?.complete && material.yesterday.alerts.length > 0);

/** 型2・型3 の交互。7日以内の最後の2/3 の逆を先に、昨日と同じ型は避ける */
function alternate(material, history, yesterday, can) {
  const since = daysBefore(material.date, MORNING_HISTORY_DAYS);
  const last = history
    .filter((h) => (h.type === 2 || h.type === 3) && h.date >= since && h.date < material.date)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.type;
  const pick = (last === 2 ? [3, 2] : [2, 3]).find((t) => can[t] && t !== yesterday);
  return pick ? { type: pick, reason: `alternate_after_${last ?? "none"}` } : null;
}

/** 受け皿: 昨日と同じ型でも、材料のある型を出す（0本にしない）。型1 はアラートが無くても1位があれば出せる */
function fallback(rookies, can, top) {
  if (rookies >= 1) return { type: 3, reason: "fallback_rookies" };
  if (can[2]) return { type: 2, reason: "fallback_answer" };
  if (top) return { type: 1, reason: "fallback_top" };
  return { type: null, reason: "no_material" };
}

/**
 * その日の型。history は今日より前に出した型（{ date, type }、並びは問わない）
 * @param {import("./morningMaterial.js").MorningMaterial} material
 * @param {{date: string, type: number}[]} history
 * @returns {{type: 1|2|3|4|null, reason: string}}
 */
export function chooseMorningType(material, history = []) {
  if (bigFinal(material)) return { type: 4, reason: "big_final" };
  const yesterday = history.find((h) => h.date === daysBefore(material.date, 1))?.type ?? null;
  const top = topCaution(material);
  if (top?.alertBoats.length && yesterday !== 1) return { type: 1, reason: "top_has_alert" };
  const rookies = rookiesShown(material).length;
  const can = { 2: canAnswer(material), 3: rookies >= 3 };
  return alternate(material, history, yesterday, can) ?? fallback(rookies, can, top);
}
