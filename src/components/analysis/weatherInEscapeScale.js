const WIND_BIN_KEYS = [
  "head_strong",
  "head",
  "calm_cross",
  "tail",
  "tail_strong",
];
const RANKING_KEYS = ["tail_strong", "head_strong"];
const TECHNIQUES = [
  ["逃げ", "nige"],
  ["差し", "sashi"],
  ["まくり", "makuri"],
  ["まくり差し", "makurizashi"],
  ["抜き", "nuki"],
  ["恵まれ", "megumare"],
];

const REFERENCE_MIN_N = 300;

// バーの目盛り（1コース1着率 %）。全会場・会場別とも同じ尺度で描く
const SCALE_MIN = 30;
const SCALE_MAX = 75;
const toPos = (rate) =>
  Math.max(
    0,
    Math.min(100, ((rate - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100),
  );

const formatDiff = (d) =>
  d > 0 ? `+${d.toFixed(1)}` : d < 0 ? `−${Math.abs(d).toFixed(1)}` : "±0.0";
// 色は偶然の幅を超えた所だけ（plan.md §14、G4 T-10）。97.5%区間（ci、全会場の行だけが持つ）が 0 をまたがなければ上下の色、
// 区間の無い値（会場別・ランキング）は色を付けない
const ciTone = (ci) => (!ci ? "" : ci[1] < 0 ? "is-down" : ci[0] > 0 ? "is-up" : "");

// 強風のランキングの差の棒（2026-12-03 オーナー: 差の数字の列は直感的に分かりにくい）。0（会場平均）を軸に、
// 下がる会場は左、上がる会場は右へ伸ばす。目盛りは5pt刻みで、追い風・強と向かい風・強の両方の値から1つに決め、
// 切り替えても棒の長さを見比べられるようにする。左は最大の下がり幅が6割に収まる幅（棒の先の左に差の数字を書く余白）
const RANK_STEP = 5;
const rankScale = (diffs) => {
  const down = Math.max(0, ...diffs.map((d) => -d));
  const up = Math.max(0, ...diffs);
  const lo = -Math.max(RANK_STEP, Math.ceil(down / 0.6 / RANK_STEP) * RANK_STEP);
  const hi = Math.max(RANK_STEP, Math.ceil(up / RANK_STEP) * RANK_STEP);
  return { lo, hi, at: (d) => ((d - lo) / (hi - lo)) * 100 };
};

export {
  RANK_STEP,
  rankScale,
  WIND_BIN_KEYS,
  RANKING_KEYS,
  TECHNIQUES,
  REFERENCE_MIN_N,
  toPos,
  formatDiff,
  ciTone,
};
