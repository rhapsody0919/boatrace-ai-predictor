import { COLS, POS_VERSION, posOf } from "./layoutPos.js";

/**
 * 並べ替えの後の PC の置き場。items は新しい並び順。置き場（pc）の付いた物を、この順に左上から段ごとに詰め直す。
 * layoutPos.js の shelfPack は最後の物を右端まで伸ばし段の高さをそろえるので、幅・高さを保つ今回の目的に合わず、短い棚詰めを別に書いた。
 * 各パネルの幅・高さは保ち（置き場の無い物は触らない。並び順で置かれる）、入らなければ次の段へ。段の高さは一番高い物。入力は変えない
 */
export function repackByOrder(items) {
  let x = 0;
  let y = 0;
  let rowH = 0;
  return items.map((it) => {
    const p = posOf(it);
    if (!p) return it;
    if (x > 0 && x + p.w > COLS) {
      y += rowH;
      x = 0;
      rowH = 0;
    }
    const next = { ...it, pc: { v: POS_VERSION, x, y, w: p.w, h: p.h } };
    x += p.w;
    rowH = Math.max(rowH, p.h);
    return next;
  });
}
