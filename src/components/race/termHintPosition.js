// 「?」の吹き出しの位置の計算（TermHintButton から分けた。動きは今までと同じ）
// 広い画面では枠を広げる。220px 固定だと 1440px でも長い説明が縦に細長くなった（BOA-589）
const popoverWidth = () => (window.innerWidth >= 1024 ? 320 : 220);
const VIEWPORT_MARGIN = 8;
// 下にこれだけの高さが無ければ、上に余裕があるとき上に開く
const MIN_COMFORTABLE_HEIGHT = 320;

export function computePopoverPosition(rect) {
  const left = Math.min(
    Math.max(rect.left, VIEWPORT_MARGIN),
    window.innerWidth - popoverWidth() - VIEWPORT_MARGIN,
  );
  // 下に十分な余白が無ければ上に開く。長い説明（Fバッジの説明等）が画面下で
  // 120px の枠に押し込められ、肝心の後半が読めなかった（BOA-440 ファン評価2周目）。
  // 開いた側に収まらない分は中でスクロールさせる
  // 画面下に固定のナビ（レース詳細の会場・R移動）があれば、その高さも空ける。ナビの裏に枠の下端が
  // 重なり、本文の末尾が見えなかった（BOA-589 ファン評価2周目）
  const bottomNav =
    document.querySelector(".race-bottom-nav")?.getBoundingClientRect()
      .height ?? 0;
  const spaceBelow =
    window.innerHeight - rect.bottom - 6 - VIEWPORT_MARGIN - bottomNav;
  const spaceAbove = rect.top - 6 - VIEWPORT_MARGIN;
  const openUp = spaceBelow < MIN_COMFORTABLE_HEIGHT && spaceAbove > spaceBelow;
  return openUp
    ? {
        bottom: window.innerHeight - rect.top + 6,
        left,
        width: popoverWidth(),
        maxHeight: spaceAbove,
      }
    : {
        top: rect.bottom + 6,
        left,
        width: popoverWidth(),
        maxHeight: Math.max(spaceBelow, 120),
      };
}
