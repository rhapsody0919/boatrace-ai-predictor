/**
 * /ai-prediction（AI予想の仕組みと成績）の固定の節の材料。設計: docs/design/ai-prediction-page/spec.md
 * 数字は出典のある固定値だけ。動く数字（昨日・公開後・見込みと実際）はこのファイルに置かない。
 * 帯の実績は outerAlertBands.js（manifest の写し）から作り、画面と同じ値にする。
 */
import {
  OUTER_ALERT_BAND_PAST,
  OUTER_ALERT_PAST_PERIOD,
} from "./outerAlertBands.js";

/** 入口のリンク（トップ・/today・レースの AI予想タブ・/accuracy・ブログ。spec §7）。アンカーは全部この字 */
export const AI_PREDICTION_ENTRY = Object.freeze({
  href: "/ai-prediction",
  text: "AI予想の仕組みと成績",
  note: "（外れも含む全件を載せています）",
});

export const AI_PREDICTION_TITLE = "AI予想の仕組みと成績｜外れも含む全件の実績";
export const AI_PREDICTION_DESCRIPTION =
  "龍神レーダーの AI予想の仕組みと、外れも含む全件の成績を公開。AI予想に従った場合の回収率は測っていません。";

/** 線と帯の境目（manifest.json の line・band_edges。C1 の3着以内の見込み、2023年のデータで引いた） */
export const AI_PREDICTION_LINES = Object.freeze({
  5: Object.freeze({ line: 0.654, edges: [0.688, 0.734] }),
  6: Object.freeze({ line: 0.59, edges: [0.626, 0.682] }),
});

/** 全レースの3着以内の率（確認の期、新人の艇を除く。private の stage1/cond/alert-prod.txt） */
export const AI_PREDICTION_BASE_TOP3 = Object.freeze({ 5: 0.382, 6: 0.304 });

/**
 * 全部を買ったときの回収（2019年4月〜2023年、261,342レース。stat-findings 110行、roi-base-146.txt）。
 * AI予想に従った回収ではない。単勝は1〜6号艇の順
 */
export const AI_PREDICTION_ROI = Object.freeze({
  period: "2019年4月〜2023年",
  races: 261342,
  win: Object.freeze([90.3, 76.0, 74.4, 71.1, 60.4, 38.2]),
  trifectaWith56: 58.9,
  trifectaWithout56: 68.0,
});

const BAND_NAMES = ["見込み 低", "見込み 中", "見込み 高"];

const pct = (hit, n) => Math.round((hit / n) * 100);

/** 公開前の検証の表（艇ごとに3帯と合計）。帯が欠けていたら RangeError */
export function backtestRows() {
  const rows = [];
  for (const boat of [5, 6]) {
    const bands = OUTER_ALERT_BAND_PAST[boat];
    if (!bands || bands.length !== BAND_NAMES.length) {
      throw new RangeError(`ai-prediction: ${boat}号艇の帯の数が ${BAND_NAMES.length} でない`);
    }
    let n = 0;
    let hit = 0;
    bands.forEach((b, i) => {
      n += b.n;
      hit += b.hit;
      rows.push({ boat, label: `${boat}号艇 ${BAND_NAMES[i]}`, n: b.n, hit: b.hit, rate: pct(b.hit, b.n), total: false });
    });
    rows.push({ boat, label: `${boat}号艇 合計`, n, hit, rate: pct(hit, n), total: true });
  }
  return rows;
}

export const backtestPeriod = () => OUTER_ALERT_PAST_PERIOD;

const pc1 = (x) => (x * 100).toFixed(1);

/** 艇の3つの帯（低・中・高）の見込みの範囲の字（"65.4〜68.8%"・"68.8〜73.4%"・"73.4%以上"）。線と境は AI_PREDICTION_LINES から作る */
export function bandRangeTexts(boat) {
  const l = AI_PREDICTION_LINES[boat];
  if (!l) throw new RangeError(`ai-prediction: ${boat}号艇の線が無い`);
  const [e1, e2] = l.edges;
  return [`${pc1(l.line)}〜${pc1(e1)}%`, `${pc1(e1)}〜${pc1(e2)}%`, `${pc1(e2)}%以上`];
}

/**
 * 「できないこと」の1着の見込みの文。固定の強さ（「少し上回る程度」）を言わず、値は「最近の成績」の表に任せる（値と食い違わせないため、2026-12-21）。
 * 節の名前・列の名前・比べる相手は画面の見出しと同じ字で渡す（既定が今の画面の字）
 */
export function limitWinVsOneText({ section = "最近の成績", column = "比べる相手", rival = "1号艇を選び続けた場合" } = {}) {
  return `AI予想の本命が1着になる割合は、${rival}を大きく上回るとは限りません。実際の割合は、「${section}」の表の「${column}」に並べて出しています。`;
}

/** 画面の文から避ける語（設計上の方針。公式の禁止語は glossary） */
export const AI_PREDICTION_AVOID = Object.freeze(["狙い目", "答え合わせ", "必勝", "高精度"]);
