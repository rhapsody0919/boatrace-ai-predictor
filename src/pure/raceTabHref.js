/**
 * レース詳細へのリンク先のタブ。人のカード（RaceCard・VenueRaceBlock は RaceCardState から）とボット向け HTML のモデル（botPageModel）が
 * 同じ関数で組む（ボット向けは人の画面の部分集合、ADR 0089。2026-11-27 の #3622 の後にずれて bot-html-parity が赤になった）。
 */

/** 注意度の札から押したときは AI予想タブ（注意度のカード）を開く（2026-10-18 オーナー決定） */
export const aiTabHref = (href) =>
  `${href}${href.includes("?") ? "&" : "?"}tab=aiPrediction`;

/**
 * カードの「詳細を見る」の移動先。イン崩れ注意度を出していて、そのレースに注意度があれば AI予想タブ、無ければ素の詳細
 * @param {string} raceHref - 言語の接頭辞を付けた /race/{id}
 * @param {unknown} inCaution - 札に出す注意度（中止・非公開なら null）
 */
export const raceDetailHref = (raceHref, inCaution) =>
  inCaution ? aiTabHref(raceHref) : raceHref;
