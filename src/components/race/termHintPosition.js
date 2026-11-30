// 「?」の吹き出しの位置の計算（TermHintButton から分けた。動きは今までと同じ）
const VIEWPORT_MARGIN = 8;
// 枠の幅は 320px。画面が狭ければ左右に 8px ずつ残して縮める。
// 220px 固定だと 1440px でも長い説明が縦に細長くなり（BOA-589）、375px でも約9行になって
// 説明している図をほぼ隠した（2026-11-30 visual-designer。hint-inventory/rule-proposal.md の幅と同じ値）
const popoverWidth = () =>
  Math.min(320, window.innerWidth - VIEWPORT_MARGIN * 2);
// 下にこれだけの高さが無ければ、上に余裕があるとき上に開く
const MIN_COMFORTABLE_HEIGHT = 320;

// 上に開くのを選ぶときに要る高さ（説明の5〜6行分）
const MIN_UP_HEIGHT = 160;

// preferUp: 表の見出し等の「?」。上にこの高さがあれば上に開き、下の表や図を覆わない
export function computePopoverPosition(rect, { preferUp = false } = {}) {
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
  const openUp = preferUp
    ? spaceAbove >= MIN_UP_HEIGHT
    : spaceBelow < MIN_COMFORTABLE_HEIGHT && spaceAbove > spaceBelow;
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
