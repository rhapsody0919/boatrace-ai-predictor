/**
 * 龍神ヒント（BOA-1814）の「①が負けた時」の一言。会場×①②の級の組で、①以外が勝ったレースの勝った艇と決まり手を数える。
 * 過去の回数の事実で、今日の結果は言わない。一言は cells.json の上位3つ（top）から作り、内訳の全部は loss.json。
 */

/**
 * 負けたレースがこれ未満の会場は全国で数える。1つだけ名指すのは、1番手と2番手の割合の差が偶然の幅を超える時
 * （同じ母数の中の2つの割合の差の z）。届かない時は順位を付けずに2つ並べる。3番手も1番手と偶然の幅の中なら、
 * 2つを選ぶ根拠が無いので出さない。どちらも目安（根拠なし）
 */
export const LOSS_LINES = Object.freeze({ min: 100, z: 2 });

const MARK = ["", "①", "②", "③", "④", "⑤", "⑥"];
const WAYS = ["逃げ", "差し", "まくり", "まくり差し", "抜き", "恵まれ"];

/** 値の母数の呼び方。①②の級の組で数えた行に添える */
export const pairBasis = (input) =>
  `①が${input.boats[0].grade}・②が${input.boats[1].grade}のレース`;

/** 同じ母数の中の2つの回数の差の z（多項分布の割合の差） */
export function zWithin(a, b, total) {
  const d = (a - b) / total;
  const se = Math.sqrt(((a + b) / total - d * d) / total);
  if (!se) return d ? Infinity : 0;
  return d / se;
}

// 2〜6号艇の「逃げ」は進入が変わって1コースを取った時に出る
const nameOf = (r) =>
  r.way === "逃げ" && r.boat > 1
    ? `1コースを取った${MARK[r.boat]}の逃げ`
    : `${MARK[r.boat]}の${r.way}`;
// 2つ並べる時、決まり手が同じなら「③と④のまくり」、艇が同じなら「③のまくりとまくり差し」と1回で言う
function bothOf(a, b) {
  if (a.way === "逃げ" || b.way === "逃げ") return `${nameOf(a)}と${nameOf(b)}`;
  if (a.way === b.way) return `${MARK[a.boat]}と${MARK[b.boat]}の${a.way}`;
  if (a.boat === b.boat) return `${nameOf(a)}と${b.way}`;
  return `${nameOf(a)}と${nameOf(b)}`;
}
// 並べる時と内訳は、回数の順でなく艇番・決まり手の決まった順
const byBoat = (a, b) =>
  a.boat - b.boat || WAYS.indexOf(a.way) - WAYS.indexOf(b.way);

// 会場（少なければ全国）の上位3つ
function topOf(input, data) {
  const pair = `${input.boats[0].grade}・${input.boats[1].grade}`;
  for (const [at, scope] of [
    [input.venue, input.venueName],
    ["全国", "全国"],
  ]) {
    const [total = 0, ...list] = data.top[`${at}|${pair}`] ?? [];
    if (total < LOSS_LINES.min) continue;
    const rows = [0, 3, 6]
      .filter((i) => list[i + 2])
      .map((i) => ({ boat: list[i], way: list[i + 1], count: list[i + 2] }));
    // 末尾は、多い順の1つ目・2つ目の艇の勝ちの数
    return { at, pair, scope, total, rows, wins: list.at(-1) };
  }
  return null;
}

// ∨の中に全部出す内訳。loss.json をまだ読んでいなければ null
function breakdownOf({ at, pair, total }, loss) {
  if (!loss) return null;
  const head = `loss|${at}|${pair}|`;
  return Object.keys(loss)
    .filter((k) => k.startsWith(head))
    .map((k) => {
      const [boat, way] = k.slice(head.length).split("|");
      return { boat: Number(boat), way, count: loss[k][0] };
    })
    .sort(byBoat)
    .map((r) => withRate(r, total));
}

// 閉じた面の行は艇ごと: その艇の勝ちの割合と、名指した決まり手の割合
function byWinner(named, wins, total) {
  return [...new Set(named.map((r) => r.boat))].map((boat) => {
    const ways = named
      .filter((r) => r.boat === boat)
      .map((r) => ({ way: r.way, rate: r.count / total }));
    const label = `${MARK[boat]}の勝ち`;
    return { boat, label, rate: wins.get(boat) / total, ways };
  });
}

const withRate = (r, total) => ({
  boat: r.boat,
  label: nameOf(r),
  count: r.count,
  rate: r.count / total,
});

export function lossLine(input, data) {
  const found = topOf(input, data);
  if (!found || found.rows.length < 2) return null;
  const { scope, total, rows } = found;
  const near = (r) => zWithin(rows[0].count, r.count, total) < LOSS_LINES.z;
  const clear = !near(rows[1]);
  if (!clear && rows[2] && near(rows[2])) return null;
  const [first, second] = clear
    ? rows.slice(0, 2)
    : rows.slice(0, 2).sort(byBoat);
  const at =
    scope === "全国" ? "全国では、①が負けた時は" : `${scope}で①が負けた時は、`;
  const text = `${at}${clear ? nameOf(first) : bothOf(first, second)}が多かった`;
  const named = clear ? [first] : [first, second];
  const wins = new Map(rows.slice(0, 2).map((r, i) => [r.boat, found.wins[i]]));
  return {
    family: "loss",
    boats: named.map((r) => r.boat),
    text,
    rate: first.count / total,
    n: total,
    wins: first.count,
    refLabel: nameOf(second),
    refRate: second.count / total,
    // 閉じた面に割合を出す行（1つ名指しは1行、並べる時は2行）
    shown: named.map((r) => withRate(r, total)),
    winners: byWinner(named, wins, total),
    breakdown: breakdownOf(found, data.loss),
    basis: pairBasis(input),
    label: nameOf(first),
    countText: `${scope} / ①${input.boats[0].grade}・②${input.boats[1].grade}のレース / ①負け / ${total.toLocaleString("ja-JP")}レース`,
    even: false,
    condition: null,
    period: null,
    scope,
    shownBoat: null,
  };
}
