/**
 * ST の公式の書き方（0.15 → 「.15」。小数2桁で先頭の 0 を落とす）。フライングの「F.01」の数字の側にも使う
 * （BOA-583）。ST の表記をこの1つに寄せる（docs/design/definition-unify/inventory.md §4.3 の4）
 */
export const formatStShort = (v) => Number(v).toFixed(2).replace(/^0/, "");
