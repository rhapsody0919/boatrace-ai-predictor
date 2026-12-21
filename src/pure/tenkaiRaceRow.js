/**
 * 展開の材料カードのレース単位の1段「外からのまくり系の1着」（純関数）。設計: docs/design/race-tenkai-materials/race-row.md
 *
 * 枠番ごとの級の組み合わせ（枠2の級 × 枠1の級 × 枠3〜6の A1 の数 0/1/2+）で、過去のレースの k/n を引く。
 * 表は引数で受ける（src/data/tenkaiRaceCells.json、台本 scripts/analysis/wall-race-level/build-cells.py が作る）。
 * k2 = 3〜6コースの艇がまくり・まくり差しで1着、k3 = うち4〜6コース（同じセルの中で数えるので k3 ≤ k2）。
 * 事実の数え上げだけを返す。判定の名前・順位・良し悪しは作らない。予測の値ではなく、同じ級の組み合わせだった過去のレースの頻度。
 */
const CLASSES = ["A1", "A2", "B1", "B2"];

/** 枠1〜6 の級（["A1", ...] 長さ6）→ セルの名前 "枠2の級|枠1の級|外のA1数"。そろわなければ null */
export function raceRowKey(classes) {
  if (!Array.isArray(classes) || classes.length !== 6) return null;
  if (!classes.every((c) => CLASSES.includes(c))) return null;
  const outsideA1 = Math.min(classes.slice(2).filter((c) => c === "A1").length, 2);
  return `${classes[1]}|${classes[0]}|${outsideA1}`;
}

/** 表の中の n が下限（table.minN）に満たないセル・そろわない級は null（数字を出さない） */
export function buildRaceRow(classes, table) {
  const key = raceRowKey(classes);
  const cell = key ? table.cells[key] : null;
  if (!cell || cell[0] < table.minN) return null;
  const [n, k2, k3] = cell;
  const [total, total2, total3] = table.total;
  return { key, n, k2, k3, rate2: k2 / n, rate3: k3 / n, base2: total2 / total, base3: total3 / total, asOf: table.asOf, from: table.from };
}
