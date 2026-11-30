/**
 * 超展開データ（AttackDefenseTable）のセルの値の算出（純関数）。
 *
 * 画面（src/components/race/AttackDefenseTable.jsx）と、全貌動画の材料
 * （sns-video-studio/remotion/scripts/full-picture/fetch-materials.mjs）が同じ値を出すため、
 * 表の中にあった計算を手を加えずにここへ移した。
 *
 * 入力は toWakuRacerStats（src/utils/racerStats.js）の1艇分。キーはすべて枠番で、実進入コースではない
 * （BOA-284）。値の作り方（scripts/analysis/aggregate-racer-stats.js）:
 *   - attackDistribution: 全期間の、選手が1着の走の決まり手の内訳（分母は勝ち数）。勝ち5未満は全国の既定の分布
 *   - defenseDistribution: 全期間の、1着でない走の勝者の決まり手の内訳（分母は負け数）
 *   - wakuRaceCounts: 枠番別の出走数・勝数（直近365日、BOA-824）
 * セルの回数は「直近365日の勝ち（負け）数」を内訳の割合で最大剰余法で配ったもの（和が勝ち・負け数とそろう。帯と同じ）。分母は直近365日の出走数。
 *
 * Node からも読むため、import は拡張子付き。
 */
import {
  COURSE_DEFAULT_DISTRIBUTION,
  COURSE_DEFAULT_DEFENSE,
} from "../pure/winningTechniques.js";

// 全国平均 攻撃分布（14,155レース集計）。集計側の既定の分布と同じもの
const DEFAULT_ATTACK = COURSE_DEFAULT_DISTRIBUTION;

// 全国平均 防御分布（1号艇の分だけ使う。集計側の既定と同じもの）
const DEFAULT_DEFENSE = { 1: COURSE_DEFAULT_DEFENSE[1] };

// 表示する行の定義（文言は i18n キーで管理）
export const TECHNIQUE_ROWS = [
  {
    key: "nige",
    label1Key: "attackDefense.nige",
    labelOtherKey: null,
    course1Only: true,
  },
  {
    key: "sashi",
    label1Key: "attackDefense.sashiDefense",
    labelOtherKey: "attackDefense.sashiAttack",
  },
  {
    key: "makuri",
    label1Key: "attackDefense.makuriDefense",
    labelOtherKey: "attackDefense.makuriAttack",
  },
  {
    key: "makurizashi",
    label1Key: "attackDefense.makurizashiDefense",
    labelOtherKey: "attackDefense.makurizashiAttack",
  },
  {
    key: "other",
    label1Key: "attackDefense.other",
    labelOtherKey: "attackDefense.other",
    composite: ["nuki", "megumare"],
  },
];

function calcCount(dist, technique, base) {
  if (!dist || !base) return null;
  const rate = dist[technique];
  if (rate == null || rate === 0) return 0;
  return Math.round(rate * base);
}

/** 全枠番合計勝利数（直近365日）。2未満は全国平均、2〜4は参考の表示 */
export function getTotalWins(stats) {
  const counts = stats.wakuRaceCounts;
  if (!counts) return 0;
  let sum = 0;
  for (const c of Object.values(counts)) {
    sum += c.wins || 0;
  }
  return sum;
}

/** 分布 dist の keys の割合の合計（無ければ 0） */
function sumRates(dist, keys) {
  let sum = 0;
  for (const k of keys) sum += dist?.[k] || 0;
  return sum;
}

// 全国平均値のデフォルト率を取得
function getDefaultRate(row, waku) {
  if (waku === 1 && row.key === "nige") return DEFAULT_ATTACK[1]?.nige || 0;
  // 1号艇の守りは防御の分布、それ以外は攻撃の分布
  const dist = waku === 1 ? DEFAULT_DEFENSE[1] : DEFAULT_ATTACK[waku];
  if (row.composite) return sumRates(dist, row.composite);
  return dist?.[row.key] || 0;
}

/**
 * attackDistribution が集計側の既定の分布（全期間の勝ち5未満で差し替えたもの）か。
 * 既定の分布から出た回数は、その選手の値ではない
 */
export function isDefaultAttackDistribution(dist) {
  if (!dist) return false;
  const keys = Object.keys(DEFAULT_ATTACK);
  if (Object.keys(dist).length !== keys.length) return false;
  return keys.every((c) => {
    const a = dist[c];
    const b = DEFAULT_ATTACK[c];
    if (!a) return false;
    const ak = Object.keys(a);
    return (
      ak.length === Object.keys(b).length && ak.every((k) => a[k] === b[k])
    );
  });
}

const toFraction = (count, total) =>
  count != null ? `${count}/${total}` : "-";

/** 通常のセルの「回数/分母」。1号艇の逃げは攻め、1号艇のそれ以外は負け数が分母の守り、他の艇は攻め。回数は帯と同じ最大剰余法（bandSegments） */
function cellFraction(row, waku, stats, wakuStr, wins, total) {
  const attack = stats.attackDistribution?.[wakuStr];
  if (waku === 1 && row.key === "nige") {
    return toFraction(calcCount(attack, "nige", wins), total);
  }
  // 防御: 負けた回数が分母
  const defense = waku === 1;
  const base = defense ? total - wins : wins;
  const dist = defense ? stats.defenseDistribution?.[wakuStr] : attack;
  const seg = bandSegments(dist, base).find((x) => x.key === row.key);
  return `${seg?.count ?? 0}/${total}`;
}

/**
 * セルの値: 回数/分母
 * 戻り値: string | { type: 'default'|'reference', value: string }
 *   default は全国平均の%（その選手の値ではない）、reference は勝ち2〜4の参考値
 */
export function getCellValue(row, waku, stats, wakuStr, wins, total) {
  if (row.course1Only && waku !== 1) return "-";
  if (!total) return "-";

  const totalWins = getTotalWins(stats);
  const isInsufficient = totalWins < 2;
  const isReference = totalWins >= 2 && totalWins < 5;

  // データ不足: 全国平均値を%で薄字表示
  if (isInsufficient) {
    const rate = getDefaultRate(row, waku);
    if (rate === 0) return "-";
    return { type: "default", value: `${Math.round(rate * 100)}%` };
  }

  // 攻めの分布が全国の既定（全期間の1着5未満で集計が差し替えた物）なら、攻めのセル（1号艇の逃げ・2〜6号艇）は回数を出さない（帯の few と同じ。
  // 全国の%は1着のうちの割合で「/出走」と物差しが違う）。1着0の「0/N」と1号艇の守り（本人の負けの実データ）は出す
  const attackCell = waku !== 1 || row.key === "nige";
  if (
    attackCell &&
    wins > 0 &&
    isDefaultAttackDistribution(stats.attackDistribution)
  )
    return "-";
  const val = cellFraction(row, waku, stats, wakuStr, wins, total);
  return isReference ? { type: "reference", value: val } : val;
}

/**
 * 1艇分の表の列（画面の1列と同じ値）。
 * @param {{boatNumber: number, attackDistribution: object|null, defenseDistribution: object|null, wakuRaceCounts: object|null}} stats
 * @returns {{waku: number, wins: number, total: number, cells: Record<string, string|{type: string, value: string}>}}
 */
export function attackDefenseColumn(stats) {
  const waku = stats.boatNumber;
  const wakuStr = String(waku);
  const counts = stats.wakuRaceCounts?.[wakuStr];
  const wins = counts?.wins || 0;
  const total = counts?.total || 0;
  const cells = Object.fromEntries(
    TECHNIQUE_ROWS.map((row) => [
      row.key,
      getCellValue(row, waku, stats, wakuStr, wins, total),
    ]),
  );
  return { waku, wins, total, cells };
}

// 帯（案B、G4 T-28）の区間の並び。公式の決まり手の順（逃げ・差し・まくり・まくり差し・抜き・恵まれ。逃げは1号艇の1着の側に置く）
export const BAND_KEYS = ["sashi", "makuri", "makurizashi", "other"];

// 帯と表のセルの区間。1号艇は負け数、2〜6号艇は勝ち数を最大剰余法で配り、和を元にそろえる（余りが同じなら BAND_KEYS の順）
function bandSegments(dist, base) {
  const rates = BAND_KEYS.map((key) => {
    const row = TECHNIQUE_ROWS.find((r) => r.key === key);
    return row.composite ? sumRates(dist, row.composite) : dist?.[key] || 0;
  });
  const sum = rates.reduce((a, r) => a + r, 0);
  if (!base || !sum) return base ? [{ key: "unsplit", count: base }] : [];
  const exact = rates.map((r) => (r / sum) * base);
  const counts = exact.map(Math.floor);
  const frac = (i) => exact[i] - counts[i];
  const order = BAND_KEYS.map((_, i) => i).sort(
    (x, y) => frac(y) - frac(x) || x - y,
  );
  let rest = base - counts.reduce((a, n) => a + n, 0);
  for (const i of order) if (rest-- > 0) counts[i] += 1;
  return BAND_KEYS.map((key, i) => ({ key, count: counts[i] }));
}

/** 1艇分の帯（出走＝100%）。kind: none（出走0）・few（全枠の1着が2未満か全国の既定の分布。選手の内訳でないので出さない）・defense（1号艇）・attack（2〜6号艇） */
export function attackDefenseBand(stats) {
  const waku = stats.boatNumber;
  const wakuStr = String(waku);
  const c = stats.wakuRaceCounts?.[wakuStr];
  const wins = c?.wins || 0;
  const total = c?.total || 0;
  const totalWins = getTotalWins(stats);
  const reference = totalWins >= 2 && totalWins < 5;
  const base = { waku, wins, total, reference };
  if (!total) return { ...base, kind: "none", segments: [] };
  if (totalWins < 2 || isDefaultAttackDistribution(stats.attackDistribution))
    return { ...base, kind: "few", segments: [] };
  const attackDist = stats.attackDistribution?.[wakuStr];
  const segments = bandSegments(attackDist, wins);
  if (waku !== 1) return { ...base, kind: "attack", segments };
  const nige = calcCount(attackDist, "nige", wins) ?? 0;
  return {
    ...base,
    kind: "defense",
    nige,
    otherWins: Math.max(0, wins - nige),
    segments: bandSegments(stats.defenseDistribution?.[wakuStr], total - wins),
  };
}
