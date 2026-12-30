// 龍神ヒントの集計の、1レースの行の読み方。行だけから決まる値（進入・風・モーター）。DB には接続しない
// 入力の1行 = race_id|艇番:登番:級:コース:着:ST:FかLの印:モーター2連率,…（6艇）|風向|風速|決まり手
// 無い値は空（級・風向・決まり手）か 0（登番・コース・着）
import { windSectorOf } from "../../../src/pure/windSector.js";

/** この日より前は過去の取り込み（kb_archive_*）、この日からは本体の表 */
export const MAIN_FROM = "2025-12-03";
/** モーターの入れ替え＝会場の1日の8割以上が 0.00 か空（本体の表は入れ替え直後が空）。そこから90日は機の値を使わない（どちらも目安・根拠なし） */
const SWAP_ZERO_SHARE = 0.8;
const SWAP_DAYS = 90;

export const day = (d) => Date.parse(d) / 864e5;
const num = (s) => (s === "" || s == null ? null : +s);

// F は、過去の取り込みでは負の ST、本体では印と正の ST
const parseBoat = (text, era) => {
  const [no, r, g, c, k, st, fl, mo] = text.split(":");
  const t = num(st);
  const f =
    fl === "1" && t !== null && (era === "kb" ? t < 0 : t >= 0 && t < 0.5);
  return {
    no: +no,
    r: +r,
    g,
    c: +c || null,
    k: +k || null,
    st: fl === "0" ? t : null,
    f,
    mo: num(mo),
  };
};

export function parseRace(line) {
  const [id, bs, wd, ws, kim] = line.split("|");
  const era = id.slice(0, 10) < MAIN_FROM ? "kb" : "main";
  const b = bs.split(",").map((x) => parseBoat(x, era));
  return {
    id,
    date: id.slice(0, 10),
    v: id.slice(11, 13),
    era,
    wd,
    ws: num(ws),
    kim,
    b,
  };
}

/** 6艇の進入がそろい1着が1艇のレース */
export const isFull = (r) =>
  r.b.length === 6 &&
  new Set(r.b.map((b) => b.c).filter(Boolean)).size === 6 &&
  r.b.filter((b) => b.k === 1).length === 1;

export const windBand = (ws) =>
  ws == null ? null : ws <= 2 ? "0〜2m" : ws <= 4 ? "3〜4m" : "5m以上";

/** 風5m以上の時の向き（追い・向かい・横）。弱い風・分からない向きは null */
export function windDir(r) {
  if (r.ws == null || r.ws < 5) return null;
  const x = windSectorOf({
    era: r.era,
    venueCode: +r.v,
    direction: r.wd,
    speed: r.ws,
    hasCondition: true,
  });
  if (x == null) return null;
  return x.startsWith("head") ? "向かい" : x.startsWith("tail") ? "追い" : "横";
}

/** 会場ごとの入れ替えの期間の始まり { "01": [{from, last}] } */
export function motorSwaps(races) {
  const days = new Map();
  for (const r of races) {
    const k = `${r.v}|${r.date}`;
    const [n, zero] = days.get(k) ?? [0, 0];
    days.set(k, [n + r.b.length, zero + r.b.filter((b) => !b.mo).length]);
  }
  const swaps = {};
  for (const k of [...days.keys()].sort()) {
    const [n, zero] = days.get(k);
    if (zero / n < SWAP_ZERO_SHARE) continue;
    const [v, d] = k.split("|");
    const list = (swaps[v] ??= []);
    if (!list.length || day(d) - day(list.at(-1).last) > 30)
      list.push({ from: d, last: d });
    else list.at(-1).last = d;
  }
  return swaps;
}

/** 艇ごとの「2連率 − 他の5艇の平均」。欠けと入れ替えの直後は null。境目で揺れないよう 0.001 に丸める */
export function motorDiff(r, swaps) {
  const v = r.b.map((b) => b.mo);
  const fresh = (swaps[r.v] ?? []).some(
    (s) => day(r.date) >= day(s.from) && day(r.date) - day(s.from) < SWAP_DAYS,
  );
  const zeros = v.filter((x) => !x).length;
  if (fresh || v.length !== 6 || v.some((x) => x == null) || zeros > 1)
    return null;
  const sum = v.reduce((a, x) => a + x, 0);
  return v.map((x) => Math.round((x - (sum - x) / 5) * 1000) / 1000);
}
