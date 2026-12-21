/**
 * コメント順位（AI）の入力の組み立て・記号の振り方・出力の検め（評価の台本と毎日の実行で同じ推定量にするための共通）
 *
 * 入力は着順・艇番・選手・場・日付を含まない。文をレースの鍵から決まる順に並べ、記号（A〜F）を振る。
 * 設計: docs/design/comment-ashi-rank/daily-llm-rank.md §3 段2。評価: docs/design/comment-ashi-rank/analysis/llm-rank-effect.md
 */
import crypto from "node:crypto";

export const LABELS = ["A", "B", "C", "D", "E", "F"];

/** レースの鍵から決まる並べ替え（毎回同じ。salt を変えると独立の振り方。種は sha256、31倍の和は salt の1字違いで相関した） */
export function shuffled(key, salt, xs) {
  const h = crypto.createHash("sha256").update(`${key}/${salt}`).digest();
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = h.readUInt32BE((i % 8) * 4) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 1レースの入力と、記号から艇番への対応を作る。文のある艇が2つ未満なら null（順位を付けない）
 * @param {string} key レースの鍵
 * @param {string} salt 振り方の種（評価は "run1"）
 * @param {{ boat: number, text: string }[]} boats 文のある艇
 */
export function buildRaceInput(key, salt, boats) {
  if (boats.length < 2) return null;
  const order = shuffled(key, salt, boats);
  const labels = shuffled(key, `${salt}/label`, LABELS).slice(0, order.length);
  return {
    input: { key, items: order.map((b, i) => ({ label: labels[i], text: b.text })) },
    map: Object.fromEntries(order.map((b, i) => [labels[i], b.boat])),
  };
}

/** LLM に渡す利用者の文（1行1艇「記号: 文」） */
export const userTextOf = (items) => items.map((x) => `${x.label}: ${x.text}`).join("\n");

/** 出力の形の JSON Schema（記号の並べ替えだけを許す） */
export function orderSchemaOf(labels) {
  return JSON.stringify({
    type: "object",
    properties: { order: { type: "array", items: { type: "string", enum: labels }, minItems: labels.length, maxItems: labels.length } },
    required: ["order"],
  });
}

/** 出力の順位が入力の記号のちょうど並べ替えか */
export function validOrder(order, labels) {
  return Array.isArray(order) && order.length === labels.length && [...order].sort().join() === [...labels].sort().join();
}

/** 記号の順位を艇番の順位（1 が上位）に直す。記号の並べ替えでなければ throw */
export function boatRanksOf(order, map) {
  const labels = Object.keys(map);
  if (!validOrder(order, labels)) throw new Error(`順位が記号の並べ替えでない: ${JSON.stringify(order)} / ${labels.join(",")}`);
  return order.map((label, i) => ({ boat: map[label], rank: i + 1 }));
}
