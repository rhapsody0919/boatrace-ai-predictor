/**
 * 共有ボタンの投稿文（AI予想・展開予測的中の結びの2種）の文面の選び方。
 * 文面は訳のキー v1〜vN から1つを無作為に選ぶ。キーと数をここに集め、share.js と verify が同じ物を使う。
 */

/** panel.sharePrediction の文面の数（v1〜vN） */
export const SHARE_PREDICTION_VARIANTS = 5;
/** panel.shareTurnHit.closing の文面の数（v1〜vN） */
export const SHARE_TURN_HIT_VARIANTS = 5;

export const sharePredictionKey = (variant) => `panel.sharePrediction.v${variant}`;
export const shareClosingKey = (variant) => `panel.shareTurnHit.closing.v${variant}`;

/** 1〜count の番号を選ぶ（rand は 0 以上 1 未満を返す関数。試験で差し替える） */
export const pickVariant = (count, rand = Math.random) =>
  Math.floor(rand() * count) + 1;

/** 選ばれうる全ての文面（t で引いた結果）。{ key, text } の配列 */
export const allShareVariantTexts = (t) => [
  ...Array.from({ length: SHARE_PREDICTION_VARIANTS }, (_, i) =>
    sharePredictionKey(i + 1),
  ),
  ...Array.from({ length: SHARE_TURN_HIT_VARIANTS }, (_, i) =>
    shareClosingKey(i + 1),
  ),
].map((key) => ({ key, text: t(key) }));
