/** 龍神ヒント（BOA-1814）の行を、欄の表示の形にする（期間の折り返し、今日の話の行、開いた下の行、負けた時の内訳） */

/** 「全部の勝ち方」で「ほか」にまとめる割合。目安（根拠なし） */
export const RARE_RATE = 0.01;

const month = (d) => `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月`;
export const staticPeriod = (meta) => `${month(meta.from)}〜${month(meta.to)}`;

// 「2025年5月〜」「2026年10月）」と件数（「259レース」「90走11勝」）を、それぞれ途中で切らない1語にする
const PERIOD_WORD =
  /(（?\d{4}年\d{1,2}月(?:〜|）|の記録)*|[\d,]+(?:レース|走(?:\d+勝)?))/;

/** 文を、ふつうの部分と、途中で折り返さない期間・件数の語に分ける */
export function periodParts(text) {
  return text
    .split(PERIOD_WORD)
    .map((part, i) => ({ text: part, keep: i % 2 === 1 }))
    .filter((p) => p.text);
}

const wayOf = (r) =>
  r.label.endsWith("逃げ") ? "逃げ" : r.label.split("の").at(-1);

/** 艇ごと（②〜⑥）の回数・割合と、多い決まり手2つ */
export function lossByBoat(rows, total) {
  return [2, 3, 4, 5, 6].map((boat) => {
    const mine = rows.filter((r) => r.boat === boat);
    const count = mine.reduce((sum, r) => sum + r.count, 0);
    const ways = [...mine]
      .sort((a, b) => b.count - a.count)
      .slice(0, 2)
      .map(wayOf);
    return { boat, count, rate: count / total, ways };
  });
}

/** 全部の勝ち方（艇番の順）。割合が RARE_RATE に届かない行は「ほか」にまとめ、回数の合計は total と同じ */
export function lossAll(rows, total) {
  const kept = rows.filter((r) => r.rate >= RARE_RATE);
  const rare = total - kept.reduce((sum, r) => sum + r.count, 0);
  return rare
    ? [...kept, { label: "ほか", count: rare, rate: rare / total }]
    : kept;
}

// 前付けの常連は直近2年の走で数える。走の記録（race_results）があるのはこの日からなので、2年に満たない間は実際の期間を書く
const RUNS_FROM = "2025-12-02";
const TWO_YEARS = 730 * 864e5;

/** raceDate のレースの前付けの判定に使っている走の期間 */
export function frontPeriod(raceDate) {
  const from = new Date(Date.parse(raceDate) - TWO_YEARS).toISOString();
  return from.slice(0, 10) < RUNS_FROM
    ? `${month(RUNS_FROM)}からの`
    : "直近2年の";
}

/** 開いた下の、集計の数え方の行 [項目名, 値] */
export function countNotes(families) {
  const notes = [];
  const out = ["進入が6艇そろわなかったレース"];
  if (families.includes("motor")) out.push("モーターの入れ替えから90日以内");
  notes.push(["除いたレース", out.join("・")]);
  if (families.includes("wind"))
    notes.push(["風", "2025年12月2日までは結果の風、その後は直前情報の風"]);
  return notes;
}

const MARK = ["", "①", "②", "③", "④", "⑤", "⑥"];

/** 閉じた形に出す、今日だけの話。無ければ空 */
export function todayNote(line, input) {
  const boats = line.boats ?? [];
  const name = (n) => `${MARK[n]}${input.boats[n - 1].name}`;
  // ①の本人の今日の条件の成績は、開かなくても見える所に出す（期間は開いた中）
  if (line.family === "person1" && line.conds?.length)
    return `今日の条件: ${line.conds.map((c) => c.split("（")[0]).join("・")}`;
  if (line.family === "wind") return `今日の風 ${input.windSpeed}m`;
  if (line.family === "flying") return `今日の${MARK[boats[0]]}はF持ち`;
  if (line.family === "front")
    return `今日は${boats.map(name).join("・")}がイン屋（前付けが多い）`;
  if (line.family !== "motor") return "";
  return `今日の${boats
    .map((n) => `${MARK[n]}は${input.boats[n - 1].motor2Rate.toFixed(1)}%`)
    .join("、")}`;
}

/**
 * 開いて足す物があるか。負けた時の内訳・モーターの表・少ない集計・相手の本人の今日の条件の成績が無ければ開けない。
 * ①の本人の今日の条件は閉じた形に出ているので、開く理由にしない（期間は「?」に入れる）
 */
export const hasDetail = (line) =>
  line.family === "loss" ||
  line.family === "motor" ||
  Boolean(line.extras) ||
  (line.family === "person" && Boolean(line.conds?.length));

/** 「?」に入れる説明（除いたレース・風の出どころ・前付けの多い選手の決め方） */
export function helpText(line, raceDate) {
  const conds = line.conds ?? [];
  const families = [
    line.family,
    ...(line.extras ?? []).map((f) => f.family),
    ...(conds.some((c) => c.startsWith("風")) ? ["wind"] : []),
  ];
  const notes = countNotes(families);
  if (families.includes("front"))
    notes.push([
      "前付けが多い",
      `${frontPeriod(raceDate)}2〜6号艇の走の3割以上`,
    ]);
  const text = notes.map(([name, value]) => `${name}: ${value}`);
  // ①の本人の今日の条件は、閉じた形に期間を出さないので、ここで足す
  const own = line.family === "person1" && !line.extras ? conds : [];
  return [...own, ...(line.note ? [line.note] : []), ...text].join("。");
}
