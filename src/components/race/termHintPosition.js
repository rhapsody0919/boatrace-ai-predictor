// 「?」の吹き出しの位置の計算（TermHintButton から分けた。動きは今までと同じ）
const VIEWPORT_MARGIN = 8;
// 枠の幅は 320px。画面が狭ければ左右に 8px ずつ残して縮める。
// 220px 固定だと 1440px でも長い説明が縦に細長くなり（BOA-589）、375px でも約9行になって
// 説明している図をほぼ隠した（2026-11-30 visual-designer。hint-inventory/rule-proposal.md の幅と同じ値）
const popoverWidth = (max = 320) =>
  Math.min(max, window.innerWidth - VIEWPORT_MARGIN * 2);
// 上下どちらにも入らない長い説明は、横に余裕のある PC（1024px 以上）でこの幅まで広げて測り直し、高さを抑える。
// 1440×900 で展示情報の「?」の凡例の後半が下端のぼかしに隠れた（ファン評価 2026-12-15 の P2）。480px は目安（根拠なし）
export const WIDE_POPOVER_WIDTH = 480;
export const WIDE_POPOVER_MIN_VIEWPORT = 1024;
// 下にこれだけの高さが無ければ、上に余裕があるとき上に開く
const MIN_COMFORTABLE_HEIGHT = 320;

// 上に開くのを選ぶときに要る高さ（説明の5〜6行分）
const MIN_UP_HEIGHT = 160;

// preferUp: 表の見出し等の「?」。上にこの高さがあれば上に開き、下の表や図を覆わない
// contentHeight: 開いた後に測った中身の高さ（枠線を含む）。渡せば、決めた側に入らないとき反対の側へ、
// どちらにも入らなければ「?」から離して画面の中へずらす（375px で見出しの「?」が上に開き、
// 最後の段が切れて続きの印も無かった。visual-designer 2026-12-09 の案 D）
// maxWidth: 枠の幅の上限（省けば popoverWidth の既定 320px。広げて測り直すときに WIDE_POPOVER_WIDTH）
export function computePopoverPosition(rect, { preferUp = false, contentHeight, maxWidth } = {}) {
  const width = popoverWidth(maxWidth);
  const left = Math.min(
    Math.max(rect.left, VIEWPORT_MARGIN),
    window.innerWidth - width - VIEWPORT_MARGIN,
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
  const up = { bottom: window.innerHeight - rect.top + 6, left, width, maxHeight: spaceAbove };
  const down = { top: rect.bottom + 6, left, width, maxHeight: Math.max(spaceBelow, 120) };
  if (contentHeight === undefined) return openUp ? up : down;
  // 入るかは素の余白で比べる（下の 120px の下限は返す高さにだけ使う。下限で比べるとナビの裏へはみ出す）
  const [first, second] = openUp ? [[up, spaceAbove], [down, spaceBelow]] : [[down, spaceBelow], [up, spaceAbove]];
  if (contentHeight <= first[1]) return first[0];
  if (contentHeight <= second[1]) return second[0];
  // どちらにも入らない: 片側に説明の大半が入る余白（MIN_COMFORTABLE_HEIGHT）があれば、その側に開いて下端をぼかす。
  // 「?」と見出しを覆うと、どこから開いたか見えず、もう一度押して閉じられない（ファン評価 2026-12-09）
  const roomy = [first, second].find(([, space]) => space >= MIN_COMFORTABLE_HEIGHT);
  if (roomy) return { ...roomy[0], scrolls: true };
  return insideViewport(rect, { left, width, bottomNav, contentHeight, openUp });
}

// 上下どちらも狭い（数行しか入らない）中身: 画面の高さ（下のナビを除く）いっぱいまで使い、開くはずだった側に寄せて
// 足りない分だけ「?」に重ねる。中心に置くと押した「?」と見出しを丸ごと覆い、どこから開いたか見えず、
// もう一度押して閉じられなかった（visual-designer 2026-12-09 の2周目）
function insideViewport(rect, { left, width, bottomNav, contentHeight, openUp }) {
  const room = window.innerHeight - bottomNav - VIEWPORT_MARGIN * 2;
  const height = Math.min(contentHeight, room);
  const lowest = window.innerHeight - bottomNav - VIEWPORT_MARGIN - height;
  const top = openUp
    ? Math.max(VIEWPORT_MARGIN, rect.top - 6 - height)
    : Math.min(rect.bottom + 6, lowest);
  // scrolls: 画面いっぱいでも入らない（吹き出しの下端に続きの印を出す）
  return { top: Math.min(Math.max(top, VIEWPORT_MARGIN), lowest), left, width, maxHeight: room, scrolls: contentHeight > room };
}
